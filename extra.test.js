import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  AVATAR_COUNTS,
  avatarKey,
  differentRandomAvatar,
  normalizeAvatar,
  renderAvatarSvg,
  stepAvatarPart,
} from "./dist/avatar.js";
import { encodeQrMatrix, qrSvgPath, renderQrSvg } from "./dist/qr.js";
import { createRateLimiter } from "./deploy/obs/ratelimit.mjs";

test("avatar builder wraps cleanly, randomizes differently and renders crisp SVG", () => {
  const base = normalizeAvatar({ body: 11, eyes: 0, mouth: 7, accessory: 0 });
  assert.deepEqual(stepAvatarPart(base, "body", 1).body, 0);
  assert.deepEqual(stepAvatarPart(base, "eyes", -1).eyes, AVATAR_COUNTS.eyes - 1);
  const diff = differentRandomAvatar(base, () => 0);
  assert.notEqual(avatarKey(diff), avatarKey(base));
  const svg = renderAvatarSvg(base, 64, "Mistral");
  assert.ok(svg.includes('viewBox="0 0 64 64"'));
  assert.ok(svg.includes('aria-label="Mistral"'));
});

test("zero-dep ISO 18004 QR code encoder builds valid matrices and SVG paths", () => {
  for (const url of [
    "http://localhost:8080/#room=VAJV9H",
    "https://bf-web-valaise16-dev.apps.rm3.7wse.p1.openshiftapps.com/#room=K7M2P9",
  ]) {
    const m = encodeQrMatrix(url);
    assert.ok(m.version >= 2 && m.version <= 10);
    assert.equal(m.size, 17 + m.version * 4);
    assert.equal(m.modules.length, m.size * m.size);
    const { viewBoxSize, path } = qrSvgPath(m, 3);
    assert.equal(viewBoxSize, m.size + 6);
    assert.ok(path.startsWith("M"));
    const svg = renderQrSvg(url, "QR");
    assert.ok(svg.includes("<svg") && svg.includes('data-testid="invite-qr"'));
  }
});

test("per-client sliding-window rate limiter isolates IPs and recovers after window", () => {
  let now = 10_000;
  const rl = createRateLimiter({ test_scope: { max: 3, windowMs: 1000 } }, () => now);
  assert.equal(rl.check("test_scope", "1.1.1.1").ok, true);
  assert.equal(rl.check("test_scope", "1.1.1.1").ok, true);
  assert.equal(rl.check("test_scope", "1.1.1.1").ok, true);
  const blocked = rl.check("test_scope", "1.1.1.1");
  assert.equal(blocked.ok, false);
  assert.ok(blocked.retryAfter >= 1);
  // Distinct client is unaffected
  assert.equal(rl.check("test_scope", "2.2.2.2").ok, true);
  // Recovers after window elapses
  now += 1001;
  assert.equal(rl.check("test_scope", "1.1.1.1").ok, true);
});

test("deploy/assets.json matches compiled dist outputs and server allowlist", () => {
  const assets = JSON.parse(readFileSync("deploy/assets.json", "utf8"));
  const serverSource = readFileSync("deploy/obs/server.mjs", "utf8");
  for (const file of assets) {
    assert.ok(existsSync("dist/" + file), `Missing compiled dist/${file}`);
    assert.ok(
      serverSource.includes(`"${file}"`),
      `Asset ${file} missing from server.mjs DEFAULT_ASSETS`,
    );
  }
});
