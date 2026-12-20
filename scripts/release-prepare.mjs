#!/usr/bin/env node
// Calculated semantic release preparation (REL-01, REL-02).
//
// Usage:
//   node scripts/release-prepare.mjs --check
//   node scripts/release-prepare.mjs [--bump auto|patch|minor|major] [--version X.Y.Z] [--dry-run] [--date YYYY-MM-DD]
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { SEMVER, escapeRegExp } from "./release.mjs";

const BUMP_KINDS = new Set(["auto", "patch", "minor", "major"]);
const DEFAULT_REPOSITORY = "Mistral-valaise/brain-fitness";
const DEFAULT_CHART_PATHS = [
  { path: "deploy/helm/brain-fitness/Chart.yaml", required: true, bumpChartVersion: true },
  { path: "deploy/obs/Chart.yaml", required: true, bumpChartVersion: false },
];

const CHANGELOG_HEADINGS = ["Added", "Fixed", "Changed", "Security", "Operations"];
const SKIP_TYPES = new Set(["docs", "doc", "test", "tests", "ci", "chore", "style", "build"]);
const PATCH_TYPES = new Set(["fix", "bugfix", "hotfix", "perf", "refactor", "revert", "security", "sec"]);
const MINOR_TYPES = new Set(["feat", "feature"]);
const NOISE_PATTERNS = [
  /^Merge (?:pull request #\d+|branch\b|remote-tracking branch\b|tag\b)/i,
  /^(?:fixup|squash|amend)!\s/i,
  /^WIP(?::|\s|$)/i,
  /^chore\(release\):\s*prepare\b/i,
];

export function parseSemver(value, label = "version") {
  if (typeof value !== "string" || !SEMVER.test(value)) {
    throw new Error(`Invalid ${label} '${value}'. Expected X.Y.Z.`);
  }
  const [, major, minor, patch] = SEMVER.exec(value);
  return [Number(major), Number(minor), Number(patch)];
}

export function bumpSemver(current, target) {
  const [major, minor, patch] = parseSemver(current, "current version");
  if (target === "major") return `${major + 1}.0.0`;
  if (target === "minor") return `${major}.${minor + 1}.0`;
  if (target === "patch") return `${major}.${minor}.${patch + 1}`;
  const [nextMaj, nextMin, nextPat] = parseSemver(target, "target version");
  const higher =
    nextMaj > major ||
    (nextMaj === major && (nextMin > minor || (nextMin === minor && nextPat > patch)));
  if (!higher) {
    throw new Error(`Target version ${target} must be greater than current version ${current}.`);
  }
  return target;
}

export function parseConventionalCommit(raw) {
  const text = String(raw || "").trim();
  const [subjectLine, ...rest] = text.split(/\r?\n/);
  const subject = subjectLine.trim();
  const body = rest.join("\n");
  if (!subject || NOISE_PATTERNS.some((p) => p.test(subject))) {
    return { noise: true, subject, breaking: false, releasable: false, bump: "none" };
  }
  const match = /^([a-z][a-z0-9_-]*)(?:\(([^)]+)\))?(!)?:\s*(.+)$/i.exec(subject);
  const breakingInBody = /^BREAKING[- ]CHANGE:\s*/im.test(body);
  if (!match) {
    return {
      noise: false,
      type: "other",
      scope: undefined,
      breaking: breakingInBody,
      description: subject,
      category: "Changed",
      releasable: breakingInBody,
      bump: breakingInBody ? "major" : "none",
    };
  }
  const type = match[1].toLowerCase();
  const scope = match[2]?.trim();
  const scopeLower = scope?.toLowerCase() ?? "";
  const breaking = Boolean(match[3]) || breakingInBody;
  const description = match[4].trim();

  let bump = "none";
  if (breaking) bump = "major";
  else if (MINOR_TYPES.has(type)) bump = "minor";
  else if (PATCH_TYPES.has(type)) bump = "patch";
  else if (SKIP_TYPES.has(type)) bump = "none";

  let category = "Changed";
  if (MINOR_TYPES.has(type)) category = "Added";
  else if (type === "security" || type === "sec" || scopeLower === "security") category = "Security";
  else if (type === "fix" || type === "bugfix" || type === "hotfix") category = "Fixed";
  else if (["ci", "ops", "deploy", "helm", "infra", "observability"].includes(type) ||
           ["ci", "ops", "deploy", "helm", "infra", "observability"].includes(scopeLower)) {
    category = "Operations";
  }

  return {
    noise: false,
    type,
    scope,
    breaking,
    description,
    category,
    releasable: bump !== "none",
    bump,
  };
}

export function calculateBump(commits, { currentVersion = "1.0.0", hasPreviousTag = true } = {}) {
  const list = Array.isArray(commits) ? commits : [];
  let rank = 0; // 0 = none, 1 = patch, 2 = minor, 3 = major
  const parsed = [];
  for (const entry of list) {
    const item = parseConventionalCommit(entry);
    if (item.noise) continue;
    parsed.push(item);
    if (item.bump === "major") rank = Math.max(rank, 3);
    else if (item.bump === "minor") rank = Math.max(rank, 2);
    else if (item.bump === "patch") rank = Math.max(rank, 1);
  }

  if (rank === 0) {
    return { release: false, bump: "none", nextVersion: currentVersion, commits: parsed };
  }

  if (!hasPreviousTag) {
    // Bootstrap first stable release cleanly to 1.0.0 (or currentVersion if already >= 1.0.0)
    const [maj] = parseSemver(currentVersion, "current version");
    const target = maj >= 1 ? currentVersion : "1.0.0";
    return { release: true, bump: "bootstrap", nextVersion: target, commits: parsed };
  }

  const bump = rank === 3 ? "major" : rank === 2 ? "minor" : "patch";
  return { release: true, bump, nextVersion: bumpSemver(currentVersion, bump), commits: parsed };
}

export function updateChartYaml(yamlText, { version, appVersion } = {}) {
  if (version !== undefined) parseSemver(version, "chart version");
  if (appVersion !== undefined) parseSemver(appVersion, "appVersion");
  const eol = yamlText.includes("\r\n") ? "\r\n" : "\n";
  const lines = yamlText.split(/\r?\n/);

  if (version !== undefined) {
    const pattern = /^version:\s*(?:'[^']*'|"[^"]*"|\S+)(\s*#.*)?$/;
    const idx = lines.findIndex((l) => pattern.test(l));
    if (idx === -1) throw new Error("Chart.yaml has no top-level version field.");
    const comment = pattern.exec(lines[idx])[1] ?? "";
    lines[idx] = `version: ${version}${comment}`;
  }
  if (appVersion !== undefined) {
    const pattern = /^appVersion:\s*(?:'[^']*'|"[^"]*"|\S+)(\s*#.*)?$/;
    const idx = lines.findIndex((l) => pattern.test(l));
    if (idx === -1) throw new Error("Chart.yaml has no top-level appVersion field.");
    const comment = pattern.exec(lines[idx])[1] ?? "";
    lines[idx] = `appVersion: "${appVersion}"${comment}`;
  }
  return lines.join(eol);
}

export function updateServerVersion(serverText, version) {
  parseSemver(version, "server APP_VERSION");
  const pattern = /^const APP_VERSION = "[^"]+";$/m;
  if (!pattern.test(serverText)) {
    throw new Error("deploy/obs/server.mjs has no APP_VERSION constant.");
  }
  return serverText.replace(pattern, `const APP_VERSION = "${version}";`);
}

function extractYamlScalar(yamlText, key) {
  const m = new RegExp(`^${escapeRegExp(key)}:\\s*(?:'([^']*)'|"([^"]*)"|([^\\s#]+))`, "m").exec(yamlText);
  return m ? m[1] ?? m[2] ?? m[3] : undefined;
}

export function draftChangelogSection(commits, version, date = new Date().toISOString().slice(0, 10), repository = "") {
  parseSemver(version, "version");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`Invalid date '${date}'. Expected YYYY-MM-DD.`);
  const buckets = new Map(CHANGELOG_HEADINGS.map((h) => [h, []]));
  const seen = new Set();

  for (const raw of commits) {
    const item = typeof raw === "string" ? parseConventionalCommit(raw) : raw;
    if (!item || item.noise) continue;
    const withLinks = repository
      ? item.description.replace(/\(#(\d+)\)/g, `([#$1](https://github.com/${repository}/pull/$1))`)
      : item.description;
    const prefix = item.breaking ? "**Breaking:** " : "";
    const bullet = item.scope ? `- **${item.scope}**: ${prefix}${withLinks}` : `- ${prefix}${withLinks}`;
    if (seen.has(bullet)) continue;
    seen.add(bullet);
    buckets.get(item.category || "Changed").push(bullet);
  }

  const parts = [`## [${version}] - ${date}`];
  let hasEntries = false;
  for (const heading of CHANGELOG_HEADINGS) {
    const entries = buckets.get(heading);
    if (!entries.length) continue;
    hasEntries = true;
    parts.push("", `### ${heading}`, "", ...entries);
  }
  if (!hasEntries) parts.push("", "### Changed", "", "- Maintenance and release preparation.");
  return parts.join("\n");
}

export function insertChangelogSection(changelogText, section, version, repository, previousVersion) {
  parseSemver(version, "version");
  const eol = changelogText.includes("\r\n") ? "\r\n" : "\n";
  const lines = changelogText.split(/\r?\n/);
  const existingHeading = new RegExp(`^## \\[?v?${escapeRegExp(version)}\\]?(\\s.*)?$`);
  if (lines.some((line) => existingHeading.test(line))) {
    throw new Error(`CHANGELOG.md already contains a section for version ${version}.`);
  }

  const unreleasedIdx = lines.findIndex((line) => /^## \[?Unreleased\]?(\s.*)?$/i.test(line));
  const firstReleaseIdx = lines.findIndex((line, i) => i > unreleasedIdx && /^## /.test(line));
  const linkBlockIdx = lines.findIndex((line) => /^\[[^\]]+\]:\s+\S+$/.test(line));
  const insertAt = firstReleaseIdx !== -1 ? firstReleaseIdx : linkBlockIdx !== -1 ? linkBlockIdx : lines.length;

  const before = lines.slice(0, insertAt);
  while (before.length && before.at(-1).trim() === "") before.pop();
  const after = lines.slice(insertAt);
  while (after.length && after[0].trim() === "") after.shift();

  const merged = [...before, "", ...section.trim().split(/\r?\n/)];
  if (after.length) merged.push("", ...after);

  if (repository) {
    const compareUrl = previousVersion
      ? `https://github.com/${repository}/compare/v${previousVersion}...v${version}`
      : `https://github.com/${repository}/releases/tag/v${version}`;
    const versionLink = `[${version}]: ${compareUrl}`;
    const firstLinkIdx = merged.findIndex((line) => /^\[[^\]]+\]:\s+\S+$/.test(line));
    if (firstLinkIdx !== -1) merged.splice(firstLinkIdx, 0, versionLink);
    else merged.push("", versionLink);
  }
  while (merged.length && merged.at(-1).trim() === "") merged.pop();
  return `${merged.join(eol)}${eol}`;
}

export function checkVersionSync(rootDir = process.cwd(), chartPaths = DEFAULT_CHART_PATHS) {
  const pkg = JSON.parse(readFileSync(join(rootDir, "package.json"), "utf8"));
  const version = pkg.version;
  parseSemver(version, "package.json version");

  const mismatches = [];
  for (const entry of chartPaths) {
    const full = join(rootDir, entry.path);
    if (!existsSync(full)) {
      if (entry.required) mismatches.push({ file: entry.path, reason: "missing" });
      continue;
    }
    const appVersion = extractYamlScalar(readFileSync(full, "utf8"), "appVersion");
    if (appVersion !== version) {
      mismatches.push({ file: entry.path, reason: `appVersion '${appVersion}' != '${version}'` });
    }
  }

  for (const file of ["deploy/obs/server.mjs", "src/footer.ts"]) {
    const source = readFileSync(join(rootDir, file), "utf8");
    const actual = /^(?:export )?const APP_VERSION = "([^"]+)";$/m.exec(source)?.[1];
    if (actual !== version) mismatches.push({ file, reason: `APP_VERSION '${actual}' != '${version}'` });
  }
  const lock = JSON.parse(readFileSync(join(rootDir, "package-lock.json"), "utf8"));
  if (lock.version !== version || lock.packages?.[""]?.version !== version) {
    mismatches.push({ file: "package-lock.json", reason: "npm root version drift" });
  }

  return { ok: mismatches.length === 0, version, mismatches };
}

function runGit(args, cwd) {
  return spawnSync("git", args, { cwd, encoding: "utf8" });
}

function getCommitsSinceLatestTag(rootDir) {
  const latest = runGit(["describe", "--tags", "--abbrev=0", "--match", "v*"], rootDir);
  if (latest.status === 0) {
    const tag = latest.stdout.trim();
    const log = runGit(["log", `${tag}..HEAD`, "--format=%B%x1e"], rootDir);
    if (log.status !== 0) throw new Error(`git log failed: ${log.stderr.trim()}`);
    return {
      hasPreviousTag: true,
      previousVersion: tag.replace(/^v/, ""),
      commits: log.stdout.split("\x1e").map((s) => s.trim()).filter(Boolean),
    };
  }
  const log = runGit(["log", "--format=%B%x1e"], rootDir);
  return {
    hasPreviousTag: false,
    previousVersion: undefined,
    commits: log.status === 0 ? log.stdout.split("\x1e").map((s) => s.trim()).filter(Boolean) : [],
  };
}

function resolveRepository(rootDir) {
  if (process.env.GITHUB_REPOSITORY) return process.env.GITHUB_REPOSITORY;
  const remote = runGit(["remote", "get-url", "origin"], rootDir);
  const m = remote.status === 0 && /github\.com[:/]([^/]+\/[^/.]+?)(?:\.git)?$/.exec(remote.stdout.trim());
  return m ? m[1] : DEFAULT_REPOSITORY;
}

function parseArgs(args) {
  const opts = { check: false, dryRun: false, bump: "auto", version: undefined, date: undefined };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--check") opts.check = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--bump") {
      const v = args[++i];
      if (!BUMP_KINDS.has(v)) throw new Error(`Invalid --bump '${v}'.`);
      opts.bump = v;
    } else if (a === "--version") opts.version = args[++i];
    else if (a === "--date") opts.date = args[++i];
    else throw new Error(`Unknown option '${a}'.`);
  }
  return opts;
}

export function prepareRelease(args, rootDir = process.cwd()) {
  const opts = parseArgs(args);
  if (opts.check) {
    const res = checkVersionSync(rootDir);
    if (!res.ok) {
      throw new Error(`Version sync check failed (${res.version}): ${res.mismatches.map((m) => `${m.file}: ${m.reason}`).join("; ")}`);
    }
    return { check: true, version: res.version };
  }

  const pkgPath = join(rootDir, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  const currentVersion = pkg.version;
  const { hasPreviousTag, previousVersion, commits } = getCommitsSinceLatestTag(rootDir);

  let nextVersion;
  let release = true;
  let bumpKind = opts.bump;

  if (opts.version) {
    nextVersion = hasPreviousTag || opts.version !== currentVersion
      ? bumpSemver(currentVersion, opts.version)
      : opts.version;
    bumpKind = "explicit";
  } else if (opts.bump === "auto") {
    const calc = calculateBump(commits, { currentVersion, hasPreviousTag });
    release = calc.release;
    bumpKind = calc.bump;
    nextVersion = calc.nextVersion;
  } else {
    nextVersion = hasPreviousTag ? bumpSemver(currentVersion, opts.bump) : currentVersion;
  }

  if (!release) {
    return { release: false, bump: "none", version: currentVersion };
  }

  const [curMaj, curMin] = parseSemver(currentVersion);
  const [nextMaj, nextMin] = parseSemver(nextVersion);
  const chartBump = nextMaj > curMaj || nextMin > curMin ? "minor" : "patch";

  const mainChartPath = join(rootDir, "deploy/helm/brain-fitness/Chart.yaml");
  const mainChartText = readFileSync(mainChartPath, "utf8");
  const curChartVer = extractYamlScalar(mainChartText, "version");
  const nextChartVer = nextVersion === currentVersion ? curChartVer : bumpSemver(curChartVer, chartBump);
  const updatedMainChart = updateChartYaml(mainChartText, { version: nextChartVer, appVersion: nextVersion });

  const obsChartPath = join(rootDir, "deploy/obs/Chart.yaml");
  const updatedObsChart = existsSync(obsChartPath)
    ? updateChartYaml(readFileSync(obsChartPath, "utf8"), { appVersion: nextVersion })
    : undefined;

  const serverPath = join(rootDir, "deploy/obs/server.mjs");
  const updatedServer = updateServerVersion(readFileSync(serverPath, "utf8"), nextVersion);
  const footerPath = join(rootDir, "src/footer.ts");
  const footer = readFileSync(footerPath, "utf8");
  const pattern = /^(export const APP_VERSION = )"[^"]+";$/m;
  if (!pattern.test(footer)) throw new Error("Missing footer APP_VERSION");
  const updatedFooter = footer.replace(pattern, (_, prefix) => `${prefix}"${nextVersion}";`);

  const repo = resolveRepository(rootDir);
  const changelogPath = join(rootDir, "CHANGELOG.md");
  const curChangelog = existsSync(changelogPath) ? readFileSync(changelogPath, "utf8") : "# Changelog\n";
  const alreadyHasSection = new RegExp(`^## \\[?v?${escapeRegExp(nextVersion)}\\]?(\\s|$)`, "m").test(curChangelog);
  const updatedChangelog = alreadyHasSection
    ? curChangelog
    : insertChangelogSection(
        curChangelog,
        draftChangelogSection(commits, nextVersion, opts.date, repo),
        nextVersion,
        repo,
        previousVersion,
      );

  if (!opts.dryRun) {
    writeFileSync(pkgPath, `${JSON.stringify({ ...pkg, version: nextVersion }, null, 2)}\n`);
    writeFileSync(mainChartPath, updatedMainChart);
    if (updatedObsChart !== undefined) writeFileSync(obsChartPath, updatedObsChart);
    writeFileSync(serverPath, updatedServer);
    writeFileSync(footerPath, updatedFooter);
    const npm = spawnSync("npm", ["install", "--package-lock-only", "--ignore-scripts", "--offline", "--no-audit"], { cwd: rootDir, encoding: "utf8" });
    if (npm.status !== 0) throw new Error(npm.error?.message ?? npm.stderr);
    writeFileSync(changelogPath, updatedChangelog);
  }

  return { release: true, bump: bumpKind, version: nextVersion, chartVersion: nextChartVer };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    const res = prepareRelease(process.argv.slice(2));
    if (res.check) {
      console.log(`Versions are in sync (${res.version}).`);
    } else {
      if (process.env.GITHUB_OUTPUT) {
        appendFileSync(
          process.env.GITHUB_OUTPUT,
          `release=${res.release}\nbump=${res.bump}\nversion=${res.version}\n`,
        );
      }
      console.log(`release=${res.release}`);
      console.log(`bump=${res.bump}`);
      console.log(`version=${res.version}`);
    }
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exit(1);
  }
}
