import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { verifyReleaseArtifact } from "../lib/release-artifact.mjs";
const sha = "a".repeat(40);
function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "release-artifact-"));
  fs.mkdirSync(path.join(dir, ".next"));
  const files = {
    ".next/required-server-files.json": JSON.stringify({
      config: { deploymentId: sha },
    }),
    ".next/BUILD_ID": "fixture-build",
    "next.config.mjs": "export default {};",
    "package.json": "{}",
  };
  for (const [name, value] of Object.entries(files))
    fs.writeFileSync(path.join(dir, name), value);
  const manifest = {
    sourceSHA: sha,
    platform: "linux",
    arch: "x64",
    node: "v24.22.2",
    buildId: "fixture-build",
    files: Object.entries(files).map(([name, value]) => ({
      path: name,
      sha256: createHash("sha256").update(value).digest("hex"),
    })),
  };
  fs.writeFileSync(
    path.join(dir, "RELEASE_MANIFEST.json"),
    JSON.stringify(manifest),
  );
  return {
    dir,
    manifest,
    save: () =>
      fs.writeFileSync(
        path.join(dir, "RELEASE_MANIFEST.json"),
        JSON.stringify(manifest),
      ),
  };
}
test("artifact verification binds expected SHA, compiled ID and all manifested bytes", () => {
  const f = fixture();
  assert.equal(verifyReleaseArtifact(f.dir, sha).filesVerified, 4);
  assert.throws(
    () => verifyReleaseArtifact(f.dir, "b".repeat(40)),
    /COMPILED_SOURCE_MISMATCH/,
  );
  fs.writeFileSync(path.join(f.dir, "package.json"), '{"changed":true}');
  assert.throws(
    () => verifyReleaseArtifact(f.dir, sha),
    /ARTIFACT_HASH_MISMATCH/,
  );
});
test("artifact verification rejects path escapes, duplicate entries, omitted required files and hidden env", () => {
  for (const edit of [
    (m) => m.files.push({ path: "../outside", sha256: "0".repeat(64) }),
    (m) => m.files.push(m.files[0]),
    (m) => m.files.splice(2, 1),
  ]) {
    const f = fixture();
    edit(f.manifest);
    f.save();
    assert.throws(() => verifyReleaseArtifact(f.dir, sha));
  }
  const f = fixture();
  fs.writeFileSync(path.join(f.dir, ".env.production"), "FIXTURE_ONLY=true");
  assert.throws(
    () => verifyReleaseArtifact(f.dir, sha),
    /UNEXPECTED_ARTIFACT_FILE|UNAPPROVED_ENV_FILE/,
  );
});

test("artifact rejects unmanifested code while allowing the dedicated runtime cache", () => {
  const f = fixture();
  fs.mkdirSync(path.join(f.dir, ".next/cache"));
  fs.writeFileSync(path.join(f.dir, ".next/cache/runtime"), "fixture-cache");
  assert.equal(verifyReleaseArtifact(f.dir, sha).sourceSHA, sha);
  fs.writeFileSync(
    path.join(f.dir, ".next/unmanifested.js"),
    "fixture-added-code",
  );
  assert.throws(
    () => verifyReleaseArtifact(f.dir, sha),
    /UNEXPECTED_ARTIFACT_FILE/,
  );
});
