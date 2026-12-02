import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

// Read-only verification. Metadata/errors never contain file bodies or secrets.
export function verifyReleaseArtifact(directory, expectedSHA) {
  if (!/^[a-f0-9]{40}$/.test(expectedSHA || ""))
    throw Error("APPROVED_SOURCE_SHA_REQUIRED");
  const root = fs.realpathSync(directory);
  const manifest = JSON.parse(
    fs.readFileSync(path.join(root, "RELEASE_MANIFEST.json"), "utf8"),
  );
  const required = JSON.parse(
    fs.readFileSync(
      path.join(root, ".next/required-server-files.json"),
      "utf8",
    ),
  );
  if (
    manifest.sourceSHA !== expectedSHA ||
    required.config?.deploymentId !== expectedSHA
  )
    throw Error("COMPILED_SOURCE_MISMATCH");
  if (
    manifest.platform !== "linux" ||
    manifest.arch !== "x64" ||
    !/^v24\./.test(manifest.node || "")
  )
    throw Error("LINUX_PLATFORM_MISMATCH");
  if (!Array.isArray(manifest.files) || !manifest.files.length)
    throw Error("ARTIFACT_MANIFEST_EMPTY");
  const seen = new Set();
  for (const item of manifest.files) {
    if (
      typeof item.path !== "string" ||
      path.isAbsolute(item.path) ||
      item.path.split(/[\\/]/).includes("..") ||
      seen.has(item.path)
    )
      throw Error("UNSAFE_MANIFEST_PATH");
    seen.add(item.path);
    const file = path.join(root, item.path),
      resolved = fs.realpathSync(file);
    if (!resolved.startsWith(root + path.sep))
      throw Error("ARTIFACT_SYMLINK_ESCAPE");
    if (item.symlink) {
      if (
        !fs.lstatSync(file).isSymbolicLink() ||
        fs.readlinkSync(file) !== item.symlink
      )
        throw Error("ARTIFACT_SYMLINK_MISMATCH");
    } else if (
      !/^[a-f0-9]{64}$/.test(item.sha256 || "") ||
      createHash("sha256").update(fs.readFileSync(file)).digest("hex") !==
        item.sha256
    )
      throw Error("ARTIFACT_HASH_MISMATCH");
  }
  for (const requiredFile of [
    ".next/required-server-files.json",
    ".next/BUILD_ID",
    "next.config.mjs",
    "package.json",
  ])
    if (!seen.has(requiredFile))
      throw Error("REQUIRED_ARTIFACT_FILE_NOT_MANIFESTED");
  function rejectExtras(dir) {
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name),
        relative = path.relative(root, file).split(path.sep).join("/");
      if (relative === ".next/cache" || relative === "RELEASE_MANIFEST.json")
        continue;
      const stat = fs.lstatSync(file);
      if (stat.isDirectory()) rejectExtras(file);
      else if (!seen.has(relative)) throw Error("UNEXPECTED_ARTIFACT_FILE");
    }
  }
  rejectExtras(root);
  for (const name of [
    ".env",
    ".env.local",
    ".env.production",
    ".env.production.local",
  ])
    if (fs.existsSync(path.join(root, name)))
      throw Error("UNAPPROVED_ENV_FILE");
  return {
    sourceSHA: manifest.sourceSHA,
    buildId: manifest.buildId,
    platform: manifest.platform,
    arch: manifest.arch,
    node: manifest.node,
    filesVerified: seen.size,
  };
}
