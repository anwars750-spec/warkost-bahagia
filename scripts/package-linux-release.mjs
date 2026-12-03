// CI build packaging only. No SSH, database, deployment or environment files.
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { verifyReleaseArtifact } from "../lib/release-artifact.mjs";
if (
  process.platform !== "linux" ||
  process.arch !== "x64" ||
  process.env.GITHUB_ACTIONS !== "true"
)
  throw Error("Use the approved Linux x64 CI runner");
const sha = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
if (
  process.env.WARKOST_BUILD_SHA !== sha ||
  execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], {
    encoding: "utf8",
  }).trim()
)
  throw Error("Release source identity mismatch");
for (const file of [
  ".env",
  ".env.local",
  ".env.production",
  ".env.production.local",
])
  if (fs.existsSync(file))
    throw Error("Runtime env files must not enter build");
const required = JSON.parse(
  fs.readFileSync(".next/required-server-files.json", "utf8"),
);
if (required.config.deploymentId !== sha)
  throw Error("Compiled identity mismatch");
const output = path.resolve(process.env.RELEASE_PACKAGE_DIRECTORY || "");
if (
  !process.env.RUNNER_TEMP ||
  !output.startsWith(path.resolve(process.env.RUNNER_TEMP) + path.sep) ||
  fs.existsSync(output)
)
  throw Error("Require fresh runner-private output path");
// Next declares @playwright/test as an optional peer. npm may retain it as
// devOptional after a successful --omit=dev prune; its presence alone does not
// prove that development dependencies leaked. Check every dev-only lock entry.
const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8"));
const developmentLeaks = Object.entries(lock.packages || {})
  .filter(([name, meta]) => meta.dev === true && fs.existsSync(name))
  .map(([name]) => name);
if (developmentLeaks.length)
  throw Error("Unpruned development dependencies: " + developmentLeaks.join(", "));
const runtimePackage = JSON.parse(fs.readFileSync("package.json", "utf8"));
for (const name of Object.keys(runtimePackage.dependencies || {})) {
  if (!fs.existsSync(path.join("node_modules", name, "package.json")))
    throw Error("Missing runtime dependency: " + name);
}
fs.mkdirSync(output, { recursive: true, mode: 0o700 });
const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const standaloneFiles = new Set([
  "package.json",
  "package-lock.json",
  "next.config.mjs",
  "instrumentation.js",
  "scripts/preflight.mjs",
  "scripts/migrate-mysql.mjs",
  "scripts/verify-mysql-schema.mjs",
  "scripts/check-prelaunch-artifact.mjs",
]);
for (const file of tracked) {
  if (
    !(
      standaloneFiles.has(file) ||
      /^(app|lib|migrations|public|ops)\//.test(file)
    ) ||
    file.startsWith("public/demo/")
  )
    continue;
  const target = path.join(output, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.copyFileSync(file, target, fs.constants.COPYFILE_EXCL);
}
fs.cpSync(".next", path.join(output, ".next"), {
  recursive: true,
  filter: (source) =>
    path.relative(".next", source).split(path.sep)[0] !== "cache",
});
fs.cpSync("node_modules", path.join(output, "node_modules"), {
  recursive: true,
  verbatimSymlinks: true,
});
const manifest = {
  sourceSHA: sha,
  treeSHA: execFileSync("git", ["rev-parse", "HEAD^{tree}"], {
    encoding: "utf8",
  }).trim(),
  builtUTC: new Date().toISOString(),
  buildId: fs.readFileSync(".next/BUILD_ID", "utf8").trim(),
  platform: process.platform,
  arch: process.arch,
  node: process.version,
  glibc: process.report.getReport().header.glibcVersionRuntime,
  sharp: sharp.versions.vips,
  os: os.release(),
  migrations: {},
  files: [],
};
for (const file of tracked.filter(
  (f) => f.startsWith("migrations/") && f.endsWith(".sql"),
))
  manifest.migrations[path.basename(file)] = createHash("sha256")
    .update(execFileSync("git", ["show", sha + ":" + file]))
    .digest("hex");
function walk(dir) {
  for (const name of fs.readdirSync(dir).sort()) {
    const file = path.join(dir, name),
      stat = fs.lstatSync(file),
      relative = path.relative(output, file).split(path.sep).join("/");
    if (stat.isSymbolicLink()) {
      const resolved = fs.realpathSync(file);
      if (!resolved.startsWith(output + path.sep))
        throw Error("Artifact symlink escapes release");
      manifest.files.push({ path: relative, symlink: fs.readlinkSync(file) });
    } else if (stat.isDirectory()) walk(file);
    else
      manifest.files.push({
        path: relative,
        bytes: stat.size,
        sha256: createHash("sha256")
          .update(fs.readFileSync(file))
          .digest("hex"),
      });
  }
}
walk(output);
fs.writeFileSync(
  path.join(output, "RELEASE_MANIFEST.json"),
  JSON.stringify(manifest, null, 2),
  { flag: "wx", mode: 0o600 },
);
verifyReleaseArtifact(output, sha);
if (
  execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], {
    encoding: "utf8",
  }).trim()
)
  throw Error("Source changed during packaging");
const archive = output + ".tar.gz";
execFileSync("tar", ["-czf", archive, "-C", output, "."]);
const digest = createHash("sha256")
  .update(fs.readFileSync(archive))
  .digest("hex");
const receipt = {
  sourceSHA: sha,
  builtUTC: manifest.builtUTC,
  platform: manifest.platform,
  arch: manifest.arch,
  node: manifest.node,
  glibc: manifest.glibc,
  buildId: manifest.buildId,
  files: manifest.files.length,
  packageSHA256: digest,
  productionSecretsLoaded: false,
  customerDataIncluded: false,
  sourceUnchanged: true,
  deploymentPerformed: false,
};
fs.writeFileSync(archive + ".receipt.json", JSON.stringify(receipt, null, 2));
console.log(JSON.stringify(receipt));
