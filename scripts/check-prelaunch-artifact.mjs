// Production ExecStartPre only: reads package/config; no DB/network/file writes.
import fs from "node:fs";
import path from "node:path";
import { verifyReleaseArtifact } from "../lib/release-artifact.mjs";
import { prelaunchConfigurationErrors } from "../lib/release-mode.mjs";
const fail = (label) => {
  console.error(
    JSON.stringify({
      check: "public_prelaunch_artifact",
      status: "FAIL",
      reason: label,
    }),
  );
  process.exitCode = 1;
};
try {
  const sha = process.env.WARKOST_BUILD_SHA;
  const root = fs.realpathSync(process.cwd());
  if (
    process.platform !== "linux" ||
    process.arch !== "x64" ||
    !sha ||
    root !== path.join("/srv/warkost-production/releases", sha)
  )
    throw Error("UNAPPROVED_RUNTIME_PATH_OR_PLATFORM");
  if (
    process.env.NODE_ENV !== "production" ||
    process.env.DEPLOYMENT_ENV !== "production" ||
    process.env.WARKOST_RELEASE_MODE !== "prelaunch" ||
    process.env.CUSTOMER_ORDERING_ENABLED !== "false"
  )
    throw Error("PRELAUNCH_MODE_REQUIRED");
  const db = new URL(process.env.DATABASE_URL || "invalid:");
  if (
    db.protocol !== "mysql:" ||
    db.hostname !== "127.0.0.1" ||
    (db.port && db.port !== "3306") ||
    decodeURIComponent(db.pathname) !== "/warkost_prelaunch_review"
  )
    throw Error("REVIEW_DATABASE_IDENTITY_MISMATCH");
  if (prelaunchConfigurationErrors(process.env).length)
    throw Error("PRELAUNCH_CONFIGURATION_REJECTED");
  for (const name of [
    "SESSION_SECRET",
    "OTP_SECRET",
    "SMTP_HOST",
    "SMTP_USER",
    "SMTP_PASS",
    "SMTP_FROM",
  ])
    if (
      (process.env[name] || "").includes("REQUIRES_") ||
      /change[_ -]?me/i.test(process.env[name] || "")
    )
      throw Error("PLACEHOLDER_CONFIGURATION");
  if (process.env.SESSION_SECRET === process.env.OTP_SECRET)
    throw Error("SESSION_OTP_SECRET_REUSE");
  const receipt = verifyReleaseArtifact(root, sha);
  if (receipt.node !== process.version) throw Error("NODE_VERSION_MISMATCH");
  console.log(
    JSON.stringify({
      check: "public_prelaunch_artifact",
      status: "PASS",
      ...receipt,
    }),
  );
} catch (error) {
  fail(
    /^[A-Z_]+$/.test(error.message)
      ? error.message
      : "ARTIFACT_OR_CONFIGURATION_UNREADABLE",
  );
}
