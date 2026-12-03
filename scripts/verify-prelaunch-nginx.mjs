// Disposable CI proxy fixture; never reads or changes VPS configuration.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import net from "node:net";
import { once } from "node:events";
import { spawn, execFileSync, execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";
if (process.platform !== "linux" || process.env.GITHUB_ACTIONS !== "true")
  throw Error("CI_ONLY");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "warkost-nginx-fixture-"));
const port = async () => {
  const server = net.createServer();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const value = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  return value;
};
let streamEnded = false;
const upstream = http.createServer((req, res) => {
  if (req.url === "/events") {
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write("data: first\n\n");
    setTimeout(() => {
      streamEnded = true;
      res.end("data: last\n\n");
    }, 1500);
  } else {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        host: req.headers.host,
        proto: req.headers["x-forwarded-proto"],
        customIP: req.headers["x-warkost-client-ip"] || "",
        forwarded: req.headers["x-forwarded-for"],
      }),
    );
  }
});
upstream.listen(0, "127.0.0.1");
await once(upstream, "listening");
const tls = await port(),
  plain = await port();
execFileSync(
  "openssl",
  [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    root + "/key.pem",
    "-out",
    root + "/cert.pem",
    "-days",
    "1",
    "-subj",
    "/CN=warkostbahagia.com",
    "-addext",
    "subjectAltName=DNS:warkostbahagia.com,DNS:www.warkostbahagia.com",
  ],
  { stdio: "ignore" },
);
const snippet = fs
  .readFileSync("ops/production-prelaunch/nginx.conf", "utf8")
  .replaceAll("listen 80;", `listen 127.0.0.1:${plain};`)
  .replaceAll("listen 443 ssl;", `listen 127.0.0.1:${tls} ssl;`)
  .replaceAll(
    "/etc/letsencrypt/live/warkost-public-catalog/fullchain.pem",
    root + "/cert.pem",
  )
  .replaceAll(
    "/etc/letsencrypt/live/warkost-public-catalog/privkey.pem",
    root + "/key.pem",
  )
  .replaceAll("/var/log/nginx/", root + "/")
  .replaceAll("127.0.0.1:3003", `127.0.0.1:${upstream.address().port}`);
fs.writeFileSync(
  root + "/nginx.conf",
  // Redirect distro defaults too: redirect-only server blocks inherit the HTTP
  // access log, and a non-root fixture must never need /var/log or /var/lib.
  `pid ${root}/nginx.pid;\nerror_log ${root}/error.log;\nevents {}\nhttp {
    access_log ${root}/access.log;
    client_body_temp_path ${root}/client-body;
    proxy_temp_path ${root}/proxy-temp;
    fastcgi_temp_path ${root}/fastcgi-temp;
    uwsgi_temp_path ${root}/uwsgi-temp;
    scgi_temp_path ${root}/scgi-temp;
    ${snippet}
  }`,
);
const args = ["-p", root, "-c", root + "/nginx.conf"];
execFileSync("nginx", [...args, "-t"], { stdio: "pipe" });
const nginx = spawn("nginx", [...args, "-g", "daemon off;"], {
  stdio: "ignore",
});
const curl = async (host, uri, extras = []) =>
  (
    await promisify(execFile)(
      "curl",
      [
        "--silent",
        "--show-error",
        "--noproxy",
        "*",
        "--max-time",
        "5",
        "--cacert",
        root + "/cert.pem",
        "--resolve",
        `${host}:${tls}:127.0.0.1`,
        ...extras,
        `https://${host}:${tls}${uri}`,
      ],
      { encoding: "utf8" },
    )
  ).stdout;
try {
  let listening = false;
  for (let i = 0; i < 40; i++) {
    try {
      await curl("warkostbahagia.com", "/");
      listening = true;
      break;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert(listening, "fixture proxy must start");
  const data = JSON.parse(
    await curl("warkostbahagia.com", "/", [
      "-H",
      "X-Warkost-Client-IP: 9.9.9.9",
      "-H",
      "X-Forwarded-For: 8.8.8.8",
    ]),
  );
  assert.equal(data.host, "warkostbahagia.com");
  assert.equal(data.proto, "https");
  assert.equal(data.customIP, "");
  assert.equal(data.forwarded, "127.0.0.1");
  assert.match(
    await curl("www.warkostbahagia.com", "/", ["-I"]),
    /location: https:\/\/warkostbahagia\.com\//i,
  );
  for (const uri of [
    "/.env",
    "/.git/config",
    "/demo/fake.webp",
    "/api/payment/demo-complete",
    "/api/payment/midtrans/webhook",
  ])
    assert.equal(
      await curl("warkostbahagia.com", uri, [
        "-o",
        "/dev/null",
        "-w",
        "%{http_code}",
      ]),
      "404",
    );
  const stream = spawn("curl", [
    "--silent",
    "--show-error",
    "--no-buffer",
    "--noproxy",
    "*",
    "--max-time",
    "5",
    "--cacert",
    root + "/cert.pem",
    "--resolve",
    `warkostbahagia.com:${tls}:127.0.0.1`,
    `https://warkostbahagia.com:${tls}/events`,
  ]);
  const first = await Promise.race([
    once(stream.stdout, "data"),
    new Promise((_, reject) =>
      setTimeout(() => reject(Error("SSE_BUFFERED")), 4000),
    ),
  ]);
  assert.match(first[0].toString(), /data: first/);
  assert.equal(streamEnded, false);
  await once(stream, "exit");
  fs.mkdirSync(".uat/nginx-proxy-fixture", { recursive: true });
  const receipt = {
    timestampUTC: new Date().toISOString(),
    sourceSHA: process.env.WARKOST_BUILD_SHA,
    status: "PASS",
    syntax: true,
    SAN: ["warkostbahagia.com", "www.warkostbahagia.com"],
    spoofedIPStripped: true,
    blockedPaths: true,
    SSEUnbuffered: true,
    fixtureOnly: true,
    VPSVerified: false,
  };
  fs.writeFileSync(
    ".uat/nginx-proxy-fixture/receipt.json",
    JSON.stringify(receipt, null, 2),
  );
  console.log(JSON.stringify(receipt));
} finally {
  if (nginx.exitCode === null) {
    const ended = once(nginx, "exit");
    nginx.kill("SIGQUIT");
    await ended;
  }
  upstream.closeAllConnections();
  await new Promise((resolve) => upstream.close(resolve));
}
