// Same source/build; independent local fixtures. Never connects to a VPS/provider.
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { once } from "node:events";
import { createHash, randomUUID } from "node:crypto";
const root = path.resolve(".uat/release-regression-" + randomUUID());
fs.mkdirSync(root, { recursive: true });
const sha = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
if (
  execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], {
    encoding: "utf8",
  }).trim()
)
  throw Error("Commit source before release regression");
const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean)
  .sort();
const fingerprint = () =>
  createHash("sha256")
    .update(
      JSON.stringify(
        files.map((f) => [
          f,
          createHash("sha256").update(fs.readFileSync(f)).digest("hex"),
        ]),
      ),
    )
    .digest("hex");
const before = fingerprint();
const sock = net.createServer();
sock.listen(0, "127.0.0.1");
await once(sock, "listening");
const port = sock.address().port;
await new Promise((r) => sock.close(r));
// Match the existing strict auth-fixture allowlist; never loosen that guard.
const fixture = path.join(
  root,
  "customer-auth-" + randomUUID().replaceAll("-", ""),
);
fs.mkdirSync(fixture);
const env = {
  ...process.env,
  DATABASE_URL: "",
  DATABASE_PATH: path.join(fixture, "browser.db"),
  CUSTOMER_AUTH_FIXTURE_DIRECTORY: fixture,
  OTP_OUTBOX_PATH: path.join(fixture, "mail.json"),
  BASE_URL: "http://127.0.0.1:" + port,
  DEPLOYMENT_ENV: "demo",
  WARKOST_RELEASE_MODE: "",
  CUSTOMER_ORDERING_ENABLED: "false",
  PAYMENT_PROVIDER_MODE: "simulation",
  PAYMENT_WEBHOOK_SECRET: randomUUID() + randomUUID(),
  SESSION_SECRET: randomUUID() + randomUUID(),
  OTP_SECRET: randomUUID() + randomUUID(),
  UPLOAD_DIRECTORY: path.join(fixture, "uploads"),
  BACKUP_DIRECTORY: path.join(fixture, "backups"),
  EMAIL_TRANSPORT: "development",
  WEB_PUSH_VAPID_PUBLIC_KEY: "",
  WEB_PUSH_VAPID_PRIVATE_KEY: "",
  WEB_PUSH_CONTACT: "",
  SEED_DEMO_PASSWORD: "CustomerBrowserFixture#2026",
  GEOLOCATION_EXTERNAL_ENABLED: "false",
  GEOLOCATION_TRUST_PROXY: "false",
  GEOAPIFY_API_KEY: "",
  MIDTRANS_TRANSPORT_ENABLED: "false",
  MIDTRANS_PRODUCTION_ENABLED: "false",
  MIDTRANS_SANDBOX_SERVER_KEY: "",
  MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY: "",
  MIDTRANS_PRODUCTION_SERVER_KEY: "",
  MIDTRANS_PRODUCTION_SIGNATURE_SECRET_KEY: "",
  WARKOST_UAT_IOS: "1",
  WARKOST_LOCATION_BROWSER_FIXTURES: "true",
  NEXT_TELEMETRY_DISABLED: "1",
  WARKOST_BUILD_SHA: sha,
};
const seed = spawnSync(process.execPath, ["scripts/seed.mjs"], {
  env: { ...env, NODE_ENV: "test" },
  encoding: "utf8",
  windowsHide: true,
});
if (seed.status !== 0) throw Error("Fresh regression fixture failed");
const log = fs.openSync(path.join(root, "server-fixture.log"), "w");
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    env: { ...env, NODE_ENV: "production" },
    stdio: ["ignore", log, log],
    windowsHide: true,
  },
);
fs.closeSync(log);
const receipt = {
  sourceSHA: sha,
  startedUTC: new Date().toISOString(),
  freshDatabase: true,
  sourceFingerprint: before,
  providerCalls: 0,
  VPSChanges: 0,
  geoExternal: false,
};
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw Error("Regression server exited");
    const response = await fetch(env.BASE_URL + "/api/health/live").catch(
      () => null,
    );
    if (response?.ok) {
      if (response.headers.get("x-warkost-release") !== sha)
        throw Error("Compiled release header does not match source SHA");
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  if (!ready) throw Error("Regression server timeout");
  const args = process.argv.slice(2);
  const selectors = args.length ? args : ["--workers=1", "--retries=0"];
  const output = fs.openSync(path.join(root, "browser.log"), "w");
  const child = spawn(
    process.execPath,
    [
      "node_modules/@playwright/test/cli.js",
      "test",
      ...selectors,
      "--reporter=line",
      "--output=" + path.join(root, "artifacts"),
    ],
    { env, stdio: ["ignore", output, output], windowsHide: true },
  );
  fs.closeSync(output);
  const [code] = await once(child, "exit");
  receipt.endedUTC = new Date().toISOString();
  receipt.exitCode = code;
  receipt.sourceUnchanged =
    before === fingerprint() &&
    execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim() ===
      sha;
  receipt.selectors = selectors;
  // A trailing log excerpt can omit the actual failing action. Retain bounded,
  // sanitized failure blocks from this synthetic fixture, never server logs or
  // request bodies/traces. This keeps a failed gate diagnosable without retries.
  const browserLog = fs.readFileSync(path.join(root, "browser.log"), "utf8");
  receipt.failureDetails = [];
  if (code !== 0) {
    const lines = browserLog
      .replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "")
      .split(/\r?\n/);
    const starts = lines.flatMap((line, index) =>
      /^\s+\d+\) \[/.test(line) ? [index] : [],
    );
    const redact = (text) => {
      for (const name of [
        "SESSION_SECRET",
        "OTP_SECRET",
        "PAYMENT_WEBHOOK_SECRET",
        "SEED_DEMO_PASSWORD",
      ])
        if (env[name]) text = text.replaceAll(env[name], "[redacted]");
      return text
        .replace(/wb_session=[^;\s]+/gi, "wb_session=[redacted]")
        .replace(/Bearer\s+[^\s]+/gi, "Bearer [redacted]")
        .replace(/\b[a-f0-9]{64,128}\b/gi, "[digest-redacted]")
        .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[fixture-email]");
    };
    receipt.failureDetails = starts.slice(0, 10).map((index) => {
      const block = lines.slice(index, index + 55);
      const attachment = block.findIndex((line) =>
        line.includes("attachment #"),
      );
      return redact(
        block.slice(0, attachment < 0 ? block.length : attachment).join("\n"),
      ).slice(0, 4000);
    });
    console.log(
      JSON.stringify({
        syntheticFixtureFailureDetails: receipt.failureDetails,
      }),
    );
  }
  fs.writeFileSync(
    path.join(root, "receipt.json"),
    JSON.stringify(receipt, null, 2),
  );
  console.log(browserLog.slice(-5000));
  console.log(
    JSON.stringify({ receipt: path.join(root, "receipt.json"), ...receipt }),
  );
  process.exitCode = code === 0 && receipt.sourceUnchanged ? 0 : 1;
} finally {
  if (server.exitCode === null) {
    const ended = once(server, "exit");
    server.kill();
    await ended;
  }
}
