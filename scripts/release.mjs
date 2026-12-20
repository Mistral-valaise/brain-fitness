#!/usr/bin/env node
// Release metadata, planning, notes, and Helm chart digest pinning (REL-01..04).
import { spawnSync } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const DIGEST_RE = /^sha256:[0-9a-f]{64}$/;
const SHA_RE = /^[0-9a-f]{40}$/i;
const ROLLOUT_OUTCOMES = new Set(["safe", "cancelled", "expired", "unknown"]);

export function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function extractChangelogSection(changelogText, version) {
  const lines = String(changelogText).split(/\r?\n/);
  const headingRe = new RegExp(`^## \\[?v?${escapeRegExp(version)}\\]?(?:\\s|$)`);
  const start = lines.findIndex((line) => headingRe.test(line));
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^## /.test(lines[i]) || /^\[[^\]]+\]:\s+\S+$/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end).join("\n").trim();
}

export function planRelease({
  refType,
  refName,
  sha,
  repository,
  packageVersion,
  changelogText,
  tagExists = true,
}) {
  const owner = String(repository || "Mistral-valaise/brain-fitness")
    .split("/")[0]
    .toLowerCase();
  const image = `ghcr.io/${owner}/brain-fitness`;
  const shortSha = String(sha || "0000000").slice(0, 12);

  if (refType === "tag") {
    const version = String(refName || "").replace(/^v/, "");
    if (!SEMVER.test(version) || refName !== `v${version}`) {
      throw new Error(`Tag '${refName}' must match vX.Y.Z.`);
    }
    if (packageVersion !== version) {
      throw new Error(`Tag ${refName} does not match package.json version ${packageVersion}.`);
    }
    const notes = extractChangelogSection(changelogText, version);
    if (!notes) {
      throw new Error(`CHANGELOG.md is missing a section for ${version}.`);
    }
    const [major, minor] = version.split(".");
    return {
      image,
      release: true,
      auto_release: false,
      tag_name: refName,
      version,
      build_version: version,
      tags: `${version} ${major}.${minor} latest`,
    };
  }

  if (
    refType === "branch" &&
    refName === "main" &&
    tagExists === false &&
    SEMVER.test(packageVersion || "") &&
    Boolean(extractChangelogSection(changelogText, packageVersion))
  ) {
    const [major, minor] = packageVersion.split(".");
    return {
      image,
      release: true,
      auto_release: true,
      tag_name: `v${packageVersion}`,
      version: packageVersion,
      build_version: packageVersion,
      tags: `edge ${packageVersion} ${major}.${minor} latest`,
    };
  }

  return {
    image,
    release: false,
    auto_release: false,
    tag_name: "",
    version: packageVersion,
    build_version: `${packageVersion}-sha.${shortSha}`,
    tags: "edge",
  };
}

function gitTagExists(tagName) {
  if (process.env.RELEASE_TAG_EXISTS === "true") return true;
  if (process.env.RELEASE_TAG_EXISTS === "false") return false;
  const check = spawnSync("git", ["rev-parse", "-q", "--verify", `refs/tags/${tagName}`], {
    encoding: "utf8",
  });
  return check.status === 0;
}

export function pinChartDigest(valuesYaml, image, digest) {
  if (!DIGEST_RE.test(digest)) {
    throw new Error(`Invalid image digest '${digest}'. Expected sha256:<64 hex>.`);
  }
  const eol = valuesYaml.includes("\r\n") ? "\r\n" : "\n";
  const lines = valuesYaml.split(/\r?\n/);
  let replacedImage = false;
  let replacedRequire = false;
  const updated = lines.map((line) => {
    if (/^image:\s*/.test(line)) {
      replacedImage = true;
      return `image: ${image}@${digest}`;
    }
    if (/^requireDigest:\s*/.test(line)) {
      replacedRequire = true;
      return "requireDigest: true";
    }
    return line;
  });
  if (!replacedImage) throw new Error("values.yaml is missing top-level image field.");
  if (!replacedRequire) updated.push("requireDigest: true");
  return updated.join(eol);
}

export function decideTargetPromotion({
  version,
  digest,
  sha,
  existingVersionDigest = null,
  existingTagSha = null,
}) {
  if (!SEMVER.test(version)) throw new Error(`Invalid version '${version}'.`);
  if (!DIGEST_RE.test(digest)) throw new Error(`Invalid digest '${digest}'.`);
  if (!SHA_RE.test(String(sha || ""))) throw new Error(`Invalid source commit SHA '${sha}'.`);

  if (existingVersionDigest) {
    if (!DIGEST_RE.test(existingVersionDigest)) {
      throw new Error(`Invalid existing digest '${existingVersionDigest}'.`);
    }
    if (existingVersionDigest !== digest) {
      throw new Error(
        `Version ${version} already points to conflicting digest ${existingVersionDigest}; refusing to overwrite with ${digest}.`,
      );
    }
  }

  if (existingTagSha) {
    if (!SHA_RE.test(String(existingTagSha))) {
      throw new Error(`Invalid existing tag commit SHA '${existingTagSha}'.`);
    }
    if (existingTagSha.toLowerCase() !== sha.toLowerCase()) {
      throw new Error(
        `Tag v${version} already points to conflicting commit ${existingTagSha}; refusing to repoint to ${sha}.`,
      );
    }
  }

  const alreadyPublished = Boolean(existingVersionDigest && existingVersionDigest === digest);
  return {
    version,
    digest,
    sha,
    alreadyPublished,
    tagMatches: Boolean(existingTagSha && existingTagSha.toLowerCase() === sha.toLowerCase()),
    action: alreadyPublished ? "noop-same-digest" : "promote",
  };
}

export function formatRolloutProof({
  sha,
  tag = "",
  digest,
  drainStartedAt,
  drainEndedAt,
  activeRoomsFinal,
  outcome,
  blockedCreateStatus,
  zeroPiiVerified,
}) {
  if (!SHA_RE.test(String(sha || ""))) throw new Error(`Invalid commit SHA '${sha}'.`);
  if (!DIGEST_RE.test(String(digest || ""))) throw new Error(`Invalid digest '${digest}'.`);
  if (!ROLLOUT_OUTCOMES.has(outcome)) {
    throw new Error(`Invalid rollout outcome '${outcome}'. Expected safe|cancelled|expired|unknown.`);
  }
  if (!Number.isInteger(activeRoomsFinal) || activeRoomsFinal < 0) {
    throw new Error(`Invalid activeRoomsFinal '${activeRoomsFinal}'.`);
  }
  if (!Number.isInteger(blockedCreateStatus) || blockedCreateStatus < 100) {
    throw new Error(`Invalid blockedCreateStatus '${blockedCreateStatus}'.`);
  }
  if (typeof zeroPiiVerified !== "boolean") {
    throw new Error("zeroPiiVerified must be boolean.");
  }
  const refLabel = tag || "edge";
  return [
    "### Rollout Proof",
    "",
    `- **Commit SHA:** \`${sha}\``,
    `- **Release Tag:** \`${refLabel}\``,
    `- **Image Digest:** \`${digest}\``,
    `- **Drain Started:** \`${drainStartedAt}\``,
    `- **Drain Ended:** \`${drainEndedAt}\``,
    `- **activeRoomsFinal:** \`${activeRoomsFinal}\``,
    `- **outcome:** \`${outcome}\``,
    `- **blockedCreateStatus:** \`${blockedCreateStatus}\``,
    `- **zeroPiiVerified:** \`${zeroPiiVerified}\``,
    "",
  ].join("\n");
}

export function renderReleaseNotes({ version, digest, chartVersion, repository, changelogText }) {
  if (!SEMVER.test(version)) throw new Error(`Invalid version '${version}'.`);
  if (!DIGEST_RE.test(digest)) throw new Error(`Invalid digest '${digest}'.`);
  const owner = repository.split("/")[0].toLowerCase();
  const image = `ghcr.io/${owner}/brain-fitness`;
  const section = extractChangelogSection(changelogText, version) || "- Release artifacts published.";
  return [
    `## Brain Fitness ${version}`,
    "",
    section,
    "",
    "### Container Image & Verification",
    "",
    `- **Image Digest (linux/amd64, linux/arm64):** \`${image}@${digest}\``,
    `- **OCI Helm Chart:** \`oci://ghcr.io/${owner}/charts/brain-fitness --version ${chartVersion}\``,
    "",
    "Verify signature and provenance before deploying:",
    "",
    "```bash",
    `cosign verify ${image}@${digest} \\`,
    "  --certificate-oidc-issuer https://token.actions.githubusercontent.com \\",
    `  --certificate-identity-regexp '^https://github\\.com/${escapeRegExp(repository)}/\\.github/workflows/release\\.yml@'`,
    "```",
    "",
  ].join("\n");
}

function cli(args) {
  const cmd = args[0];
  if (cmd === "plan") {
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    const changelog = readFileSync("CHANGELOG.md", "utf8");
    const refType = process.env.GITHUB_REF_TYPE || "branch";
    const refName = process.env.GITHUB_REF_NAME || "main";
    const plan = planRelease({
      refType,
      refName,
      sha: process.env.GITHUB_SHA || "000000000000",
      repository: process.env.GITHUB_REPOSITORY || "Mistral-valaise/brain-fitness",
      packageVersion: pkg.version,
      changelogText: changelog,
      tagExists: refType === "branch" && refName === "main" ? gitTagExists(`v${pkg.version}`) : true,
    });
    const out = [
      `image=${plan.image}`,
      `release=${plan.release}`,
      `auto_release=${plan.auto_release}`,
      `tag_name=${plan.tag_name}`,
      `version=${plan.version}`,
      `build_version=${plan.build_version}`,
      `tags=${plan.tags}`,
    ];
    if (process.env.GITHUB_OUTPUT) {
      appendFileSync(process.env.GITHUB_OUTPUT, `${out.join("\n")}\n`);
    }
    console.log(out.join("\n"));
    return;
  }

  if (cmd === "chart-values") {
    const digestIdx = args.indexOf("--digest");
    const imageIdx = args.indexOf("--image");
    const digest = digestIdx !== -1 ? args[digestIdx + 1] : "";
    const image =
      imageIdx !== -1
        ? args[imageIdx + 1]
        : `ghcr.io/${(process.env.GITHUB_REPOSITORY || "Mistral-valaise/brain-fitness").split("/")[0].toLowerCase()}/brain-fitness`;
    const file = args.at(-1);
    const updated = pinChartDigest(readFileSync(file, "utf8"), image, digest);
    writeFileSync(file, updated);
    return;
  }

  if (cmd === "notes") {
    const digest = args[args.indexOf("--digest") + 1];
    const chartVersion = args[args.indexOf("--chart-version") + 1];
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    const changelog = readFileSync("CHANGELOG.md", "utf8");
    const notes = renderReleaseNotes({
      version: pkg.version,
      digest,
      chartVersion,
      repository: process.env.GITHUB_REPOSITORY || "Mistral-valaise/brain-fitness",
      changelogText: changelog,
    });
    process.stdout.write(notes);
    return;
  }

  if (cmd === "rollout-proof") {
    const getArg = (flag, fallback = "") => {
      const idx = args.indexOf(flag);
      return idx !== -1 ? args[idx + 1] : fallback;
    };
    const proof = formatRolloutProof({
      sha: getArg("--sha", process.env.GITHUB_SHA || ""),
      tag: getArg("--tag", ""),
      digest: getArg("--digest", ""),
      drainStartedAt: getArg("--drain-start", ""),
      drainEndedAt: getArg("--drain-end", ""),
      activeRoomsFinal: Number(getArg("--active-rooms", "0")),
      outcome: getArg("--outcome", "unknown"),
      blockedCreateStatus: Number(getArg("--blocked-status", "0")),
      zeroPiiVerified: getArg("--zero-pii", "false") === "true",
    });
    process.stdout.write(proof);
    return;
  }

  throw new Error(`Unknown command '${cmd}'. Use plan, chart-values, notes, or rollout-proof.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    cli(process.argv.slice(2));
  } catch (err) {
    console.error(`::error::${err.message}`);
    process.exit(1);
  }
}
