import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  bumpSemver,
  calculateBump,
  checkVersionSync,
  draftChangelogSection,
  insertChangelogSection,
  prepareRelease,
  updateChartYaml,
} from "./release-prepare.mjs";
import {
  decideTargetPromotion,
  formatRolloutProof,
  pinChartDigest,
  planRelease,
} from "./release.mjs";

test("REL-02: fix -> patch, feat -> minor, breaking -> major, and pure docs/test/ci skip", () => {
  assert.deepEqual(
    calculateBump(["docs: update README", "test(rooms): add edge case", "ci: pin action"], {
      currentVersion: "1.0.0",
      hasPreviousTag: true,
    }).release,
    false,
  );

  const patch = calculateBump(["docs: typo", "fix(rooms): prevent double timer"], {
    currentVersion: "1.0.0",
    hasPreviousTag: true,
  });
  assert.equal(patch.release, true);
  assert.equal(patch.bump, "patch");
  assert.equal(patch.nextVersion, "1.0.1");

  const minor = calculateBump(["fix: small bug", "feat(drain): add internal drain lock"], {
    currentVersion: "1.0.1",
    hasPreviousTag: true,
  });
  assert.equal(minor.bump, "minor");
  assert.equal(minor.nextVersion, "1.1.0");

  const majorBang = calculateBump(["feat!: drop legacy v0 room wire format"], {
    currentVersion: "1.1.0",
    hasPreviousTag: true,
  });
  assert.equal(majorBang.bump, "major");
  assert.equal(majorBang.nextVersion, "2.0.0");

  const majorFooter = calculateBump(["fix: tighten API\n\nBREAKING CHANGE: /room requires JSON content-type"], {
    currentVersion: "1.1.0",
    hasPreviousTag: true,
  });
  assert.equal(majorFooter.bump, "major");
  assert.equal(majorFooter.nextVersion, "2.0.0");

  const bootstrap = calculateBump(["feat: initial standalone release"], {
    currentVersion: "1.0.0",
    hasPreviousTag: false,
  });
  assert.equal(bootstrap.release, true);
  assert.equal(bootstrap.bump, "bootstrap");
  assert.equal(bootstrap.nextVersion, "1.0.0");
});

test("REL-02: syncs package, charts, server APP_VERSION, changelog; handles duplicate runs & partial failures", () => {
  const dir = mkdtempSync(join(tmpdir(), "bf-rel-"));
  try {
    const git = (...args) => {
      const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
      assert.equal(r.status, 0, r.stderr);
    };
    git("init", "-b", "main");
    git("config", "user.email", "test@example.invalid");
    git("config", "user.name", "Test");

    mkdirSync(join(dir, "deploy/helm/brain-fitness"), { recursive: true });
    mkdirSync(join(dir, "deploy/obs"), { recursive: true });
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src/footer.ts"), 'export const APP_VERSION = "1.0.0";\n');
    writeFileSync(join(dir, "package-lock.json"), JSON.stringify({lockfileVersion:3, name:"brain-fitness",version:"1.0.0",packages:{"":{name:"brain-fitness",version:"1.0.0"}}}));
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "brain-fitness", version: "1.0.0" }, null, 2));
    writeFileSync(join(dir, "deploy/helm/brain-fitness/Chart.yaml"), 'apiVersion: v2\nname: brain-fitness\nversion: 1.0.0\nappVersion: "1.0.0"\n');
    writeFileSync(join(dir, "deploy/obs/Chart.yaml"), 'apiVersion: v2\nname: brain-fitness-obs\nversion: 0.5.0\nappVersion: "1.0.0"\n');
    writeFileSync(join(dir, "deploy/obs/server.mjs"), 'const APP_VERSION = "1.0.0";\n');
    writeFileSync(join(dir, "CHANGELOG.md"), "# Changelog\n\n## [1.0.0] - 2026-12-14\n\n### Added\n\n- Initial release.\n");

    git("add", ".");
    git("commit", "-m", "feat: initial release");
    git("tag", "v1.0.0");

    // Docs-only commit skips release
    writeFileSync(join(dir, "README.md"), "docs\n");
    git("add", "README.md");
    git("commit", "-m", "docs: add note");
    const skipped = prepareRelease(["--bump", "auto", "--dry-run"], dir);
    assert.equal(skipped.release, false);

    // Feature commit bumps minor to 1.1.0 across all manifests
    writeFileSync(join(dir, "feature.txt"), "ok\n");
    git("add", "feature.txt");
    git("commit", "-m", "feat(drain): atomic rollout lock (#7)");
    const first = prepareRelease(["--bump", "auto", "--date", "2026-12-15"], dir);
    assert.equal(first.release, true);
    assert.equal(first.version, "1.1.0");
    assert.equal(checkVersionSync(dir).ok, true);

    assert.match(readFileSync(join(dir, "src/footer.ts"),"utf8"), /APP_VERSION = "1\.1\.0"/);
    const lockPath = join(dir, "package-lock.json");
    const lock = JSON.parse(readFileSync(lockPath, "utf8"));
    assert.equal(lock.packages[""].version, first.version);
    writeFileSync(lockPath, JSON.stringify({...lock, version:"1.0.0"}));
    assert.equal(checkVersionSync(dir).ok,false);
    writeFileSync(lockPath, JSON.stringify(lock));
    const changelog = readFileSync(join(dir, "CHANGELOG.md"), "utf8");
    assert.match(changelog, /## \[1\.1\.0\] - 2026-12-15/);
    assert.match(changelog, /\*\*drain\*\*: atomic rollout lock/);

    // Simulate partial failure (mismatched chart appVersion) -> checkVersionSync detects it
    writeFileSync(
      join(dir, "deploy/helm/brain-fitness/Chart.yaml"),
      updateChartYaml(readFileSync(join(dir, "deploy/helm/brain-fitness/Chart.yaml"), "utf8"), { appVersion: "1.0.0" }),
    );
    const broken = checkVersionSync(dir);
    assert.equal(broken.ok, false);
    assert.equal(broken.mismatches[0].file, "deploy/helm/brain-fitness/Chart.yaml");

    // Re-running explicit target repairs partial failure without duplicating CHANGELOG entry
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "brain-fitness", version: "1.0.0" }, null, 2));
    const repaired = prepareRelease(["--version", "1.1.0", "--date", "2026-12-15"], dir);
    assert.equal(repaired.version, "1.1.0");
    assert.equal(checkVersionSync(dir).ok, true);
    const matches = readFileSync(join(dir, "CHANGELOG.md"), "utf8").match(/## \[1\.1\.0\]/g);
    assert.equal(matches.length, 1);

    // Duplicate tag planning checks consistency
    const planned = planRelease({
      refType: "tag",
      refName: "v1.1.0",
      sha: "a".repeat(40),
      repository: "Mistral-valaise/brain-fitness",
      packageVersion: "1.1.0",
      changelogText: readFileSync(join(dir, "CHANGELOG.md"), "utf8"),
    });
    assert.equal(planned.release, true);
    assert.equal(planned.tags, "1.1.0 1.1 latest");
    assert.throws(() => bumpSemver("1.1.0", "1.1.0"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("REL-04: pinChartDigest enforces immutable sha256 digest", () => {
  const digest = `sha256:${"a".repeat(64)}`;
  const pinned = pinChartDigest("host: brainfitness.home.arpa\nimage: ghcr.io/x/brain-fitness:1.0.0\nrequireDigest: false\n", "ghcr.io/mistral-valaise/brain-fitness", digest);
  assert.match(pinned, new RegExp(`image: ghcr\\.io/mistral-valaise/brain-fitness@${digest}`));
  assert.match(pinned, /requireDigest: true/);
  assert.throws(() => pinChartDigest("image: latest\n", "ghcr.io/mistral-valaise/brain-fitness", "latest"));
});

test("REL-02: insertChangelogSection rejects duplicate version heading", () => {
  const section = draftChangelogSection(["fix: bug"], "1.0.1", "2026-12-15", "Mistral-valaise/brain-fitness");
  const once = insertChangelogSection("# Changelog\n", section, "1.0.1", "Mistral-valaise/brain-fitness", "1.0.0");
  assert.throws(() => insertChangelogSection(once, section, "1.0.1", "Mistral-valaise/brain-fitness", "1.0.0"));
});

test("REL-05: main auto-releases when package.json version has changelog notes and no git tag yet", () => {
  const changelog = "# Changelog\n\n## [1.2.0] - 2026-12-18\n\n### Added\n\n- Automated release.\n";
  const auto = planRelease({
    refType: "branch",
    refName: "main",
    sha: "b".repeat(40),
    repository: "Mistral-valaise/brain-fitness",
    packageVersion: "1.2.0",
    changelogText: changelog,
    tagExists: false,
  });
  assert.equal(auto.release, true);
  assert.equal(auto.auto_release, true);
  assert.equal(auto.tag_name, "v1.2.0");
  assert.equal(auto.tags, "edge 1.2.0 1.2 latest");

  // Once v1.2.0 tag exists, subsequent main commits stay edge-only
  const edge = planRelease({
    refType: "branch",
    refName: "main",
    sha: "c".repeat(40),
    repository: "Mistral-valaise/brain-fitness",
    packageVersion: "1.2.0",
    changelogText: changelog,
    tagExists: true,
  });
  assert.equal(edge.release, false);
  assert.equal(edge.auto_release, false);
  assert.equal(edge.tags, "edge");

  // Unreleased version without CHANGELOG entry stays edge-only
  const noNotes = planRelease({
    refType: "branch",
    refName: "main",
    sha: "d".repeat(40),
    repository: "Mistral-valaise/brain-fitness",
    packageVersion: "1.3.0",
    changelogText: changelog,
    tagExists: false,
  });
  assert.equal(noNotes.release, false);
  assert.equal(noNotes.tags, "edge");
});

test("AC-BF-09: main-first, tag-first, already-published same digest, and conflicting digest/tag refusal", () => {
  const sha = "a".repeat(40);
  const otherSha = "b".repeat(40);
  const digest = `sha256:${"1".repeat(64)}`;
  const otherDigest = `sha256:${"2".repeat(64)}`;
  const changelog = "# Changelog\n\n## [1.2.0] - 2026-12-20\n\n### Added\n\n- Maintenance UX.\n";

  // 1. Main-first: prepared main commit (no tag yet) promotes and creates tag once
  const mainPlan = planRelease({
    refType: "branch",
    refName: "main",
    sha,
    repository: "Mistral-valaise/brain-fitness",
    packageVersion: "1.2.0",
    changelogText: changelog,
    tagExists: false,
  });
  assert.equal(mainPlan.release, true);
  assert.equal(mainPlan.auto_release, true);
  assert.equal(mainPlan.tag_name, "v1.2.0");
  const mainDecision = decideTargetPromotion({
    version: mainPlan.version,
    digest,
    sha,
  });
  assert.equal(mainDecision.action, "promote");
  assert.equal(mainDecision.alreadyPublished, false);

  // 2. Tag-first / manual tag recovery: tag plan reuses exact immutable version decision
  const tagPlan = planRelease({
    refType: "tag",
    refName: "v1.2.0",
    sha,
    repository: "Mistral-valaise/brain-fitness",
    packageVersion: "1.2.0",
    changelogText: changelog,
  });
  assert.equal(tagPlan.release, true);
  assert.equal(tagPlan.auto_release, false);
  assert.equal(tagPlan.tags, "1.2.0 1.2 latest");

  // 3. Already-published same digest (e.g. simultaneous main + v* tag or rerun) is idempotent
  const idempotent = decideTargetPromotion({
    version: "1.2.0",
    digest,
    sha,
    existingVersionDigest: digest,
    existingTagSha: sha,
  });
  assert.equal(idempotent.action, "noop-same-digest");
  assert.equal(idempotent.alreadyPublished, true);
  assert.equal(idempotent.tagMatches, true);

  // 4. Conflicting digest for same version MUST be refused
  assert.throws(
    () =>
      decideTargetPromotion({
        version: "1.2.0",
        digest,
        sha,
        existingVersionDigest: otherDigest,
      }),
    /conflicting digest/i,
  );

  // 5. Conflicting commit SHA for existing tag MUST be refused
  assert.throws(
    () =>
      decideTargetPromotion({
        version: "1.2.0",
        digest,
        sha,
        existingTagSha: otherSha,
      }),
    /conflicting commit/i,
  );
});

test("AC-BF-08: rollout proof summary records commit SHA, tag, digest, drain timestamps, activeRooms=0, blocked-create, and zero-PII", () => {
  const sha = "c".repeat(40);
  const digest = `sha256:${"3".repeat(64)}`;
  const summary = formatRolloutProof({
    sha,
    tag: "v1.2.0",
    digest,
    drainStartedAt: "2026-12-20T14:00:00Z",
    drainEndedAt: "2026-12-20T14:00:04Z",
    activeRoomsFinal: 0,
    outcome: "safe",
    blockedCreateStatus: 503,
    zeroPiiVerified: true,
  });
  assert.match(summary, new RegExp(sha));
  assert.match(summary, /v1\.2\.0/);
  assert.match(summary, new RegExp(digest));
  assert.match(summary, /2026-12-20T14:00:00Z/);
  assert.match(summary, /2026-12-20T14:00:04Z/);
  assert.match(summary, /activeRoomsFinal.*0/i);
  assert.match(summary, /outcome.*safe/i);
  assert.match(summary, /503/);
  assert.match(summary, /zeroPiiVerified.*true/i);

  // Rejects unbounded outcome or malformed digest
  assert.throws(() =>
    formatRolloutProof({
      sha,
      tag: "v1.2.0",
      digest,
      drainStartedAt: "2026-12-20T14:00:00Z",
      drainEndedAt: "2026-12-20T14:00:04Z",
      activeRoomsFinal: 0,
      outcome: "forced",
      blockedCreateStatus: 503,
      zeroPiiVerified: true,
    }),
  );
  assert.throws(() =>
    formatRolloutProof({
      sha,
      tag: "v1.2.0",
      digest: "latest",
      drainStartedAt: "2026-12-20T14:00:00Z",
      drainEndedAt: "2026-12-20T14:00:04Z",
      activeRoomsFinal: 0,
      outcome: "safe",
      blockedCreateStatus: 503,
      zeroPiiVerified: true,
    }),
  );
});
