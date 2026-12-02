// Loopback fixture only. Does not connect to VPS, MySQL or any payment provider.
import fs from "node:fs";
import path from "node:path";
import net from "node:net";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
const root = path.resolve(".uat/prelaunch-browser-" + randomUUID());
fs.mkdirSync(root, { recursive: true });
const sha = execFileSync("git", ["rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const sock = net.createServer();
sock.listen(0, "127.0.0.1");
await once(sock, "listening");
const port = sock.address().port;
await new Promise((r) => sock.close(r));
const env = {
  ...process.env,
  DATABASE_URL: "",
  DATABASE_PATH: path.join(root, "fixture.sqlite"),
  BASE_URL: "http://127.0.0.1:" + port,
  UPLOAD_DIRECTORY: path.join(root, "uploads"),
  BACKUP_DIRECTORY: path.join(root, "backups"),
  DEPLOYMENT_ENV: "demo",
  PAYMENT_PROVIDER_MODE: "simulation",
  MIDTRANS_TRANSPORT_ENABLED: "false",
  MIDTRANS_PRODUCTION_ENABLED: "false",
  MIDTRANS_SANDBOX_SERVER_KEY: "",
  MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY: "",
  MIDTRANS_PRODUCTION_SERVER_KEY: "",
  MIDTRANS_PRODUCTION_SIGNATURE_SECRET_KEY: "",
  WARKOST_RELEASE_MODE: "prelaunch",
  CUSTOMER_ORDERING_ENABLED: "false",
  SESSION_SECRET: randomUUID() + randomUUID(),
  OTP_SECRET: randomUUID() + randomUUID(),
  PAYMENT_WEBHOOK_SECRET: randomUUID() + randomUUID(),
  EMAIL_TRANSPORT: "development",
  WEB_PUSH_VAPID_PUBLIC_KEY: "",
  WEB_PUSH_VAPID_PRIVATE_KEY: "",
  WEB_PUSH_CONTACT: "",
  GEOLOCATION_EXTERNAL_ENABLED: "false",
  GEOLOCATION_TRUST_PROXY: "false",
  GEOAPIFY_API_KEY: "",
  SEED_DEMO_PASSWORD: "PrelaunchLocalFixture#2026",
  NEXT_TELEMETRY_DISABLED: "1",
  WARKOST_BUILD_SHA: sha,
  QRIS_AUTO_CONFIRM_WORKER_DISABLED: "true",
  RELEASE_SECURITY_FIXTURE: "true",
  WARKOST_RELEASE_SECURITY_FIXTURE_FILE: path.join(
    root,
    "security-control.json",
  ),
};
const seed = spawnSync(process.execPath, ["scripts/seed.mjs"], {
  env: { ...env, NODE_ENV: "test" },
  encoding: "utf8",
  windowsHide: true,
});
if (seed.status !== 0) throw Error("Isolated fixture seed failed");
const security = spawnSync(
  process.execPath,
  ["scripts/prepare-release-security-fixture.mjs"],
  {
    env: { ...env, NODE_ENV: "test" },
    encoding: "utf8",
    windowsHide: true,
  },
);
if (security.status !== 0)
  throw Error("Isolated security fixture failed: " + security.stderr);
const counts = () => {
  const db = new DatabaseSync(env.DATABASE_PATH, { readOnly: true });
  try {
    return Object.fromEntries(
      [
        "orders",
        "payments",
        "addresses",
        "stock_reservations",
        "stock_movements",
        "print_jobs",
        "loyalty_transactions",
      ].map((t) => [t, db.prepare(`SELECT COUNT(*) n FROM ${t}`).get().n]),
    );
  } finally {
    db.close();
  }
};
const before = counts(),
  startedUTC = new Date().toISOString();
const log = fs.openSync(path.join(root, "server-private.log"), "w");
const web = spawn(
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
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (web.exitCode !== null) throw Error("Fixture server exited");
    if (
      await fetch(env.BASE_URL + "/api/health/live")
        .then((r) => r.ok)
        .catch(() => false)
    ) {
      ready = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  if (!ready) throw Error("Fixture readiness timeout");
  const output = fs.openSync(path.join(root, "browser.log"), "w");
  const tests = spawn(
    process.execPath,
    [
      "node_modules/@playwright/test/cli.js",
      "test",
      "-c",
      "playwright.prelaunch.config.mjs",
      "--output=" + path.join(root, "artifacts"),
    ],
    { env, stdio: ["ignore", output, output], windowsHide: true },
  );
  fs.closeSync(output);
  const [code] = await once(tests, "exit");
  const after = counts();
  const unchanged = JSON.stringify(before) === JSON.stringify(after);
  const sourceUnchanged =
    execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim() ===
      sha &&
    !execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], {
      encoding: "utf8",
    }).trim();
  const receipt = {
    sourceSHA: sha,
    startedUTC,
    endedUTC: new Date().toISOString(),
    exitCode: code,
    sideEffectCountsUnchanged: unchanged,
    sourceUnchanged,
    countsBefore: before,
    countsAfter: after,
    evidenceClass: "ISOLATED_BROWSER_FIXTURE_NOT_PRODUCTION",
    providerCalls: 0,
    VPSChanges: 0,
  };
  fs.writeFileSync(
    path.join(root, "receipt.json"),
    JSON.stringify(receipt, null, 2),
  );
  console.log(
    fs.readFileSync(path.join(root, "browser.log"), "utf8").slice(-6000),
  );
  console.log(
    JSON.stringify({ receipt: path.join(root, "receipt.json"), ...receipt }),
  );
  process.exitCode = code === 0 && unchanged && sourceUnchanged ? 0 : 1;
} finally {
  if (web.exitCode === null) {
    const done = once(web, "exit");
    web.kill();
    await done;
  }
}
