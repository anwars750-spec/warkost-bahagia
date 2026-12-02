# Production pre-launch: review package, NOT installed

Source: the final reviewed Git HEAD on `codex/production-prelaunch-readiness-v1`.
The accepted preparation parent is `3eaaabade5089f1256ae7d3e489c9aa706ce0b74`.
Do not substitute PR13, a Windows build, or a different SHA's test receipt.

## Gates before requesting infrastructure execution

1. Original Sandbox notification: privately verify Dashboard Signature Secret, merchant, environment and unchanged signed strings. An actual accepted callback/replay receipt on a separately approved isolated runtime is required. Fixture PASS does not close this gate.
2. Latest approved actual checkpoint: restore/parity of ledger001–037, then038 on a disposable instance, checksum/rerun and upgraded-clone recovery parity. Never run037 again or point a migration process at staging.
3. One clean source SHA: unit/build/full six-role browser regression, repeat unstable journeys, prelaunch HTTP security tests. Obtain Linux x64 Node24 artifact and digest from the CI-only workflow after explicit push approval. CI creates only a fresh synthetic MySQL schema; it cannot prove the actual checkpoint gate.
4. Approved public data:17 Owner-approved Manager products, exact name/price/original media mapping; exclude Beef Slice BBQ, Kopi Susu Rumah, Biji Kopi Arabica Sukabumi – Medium Roast and the demo banner. Import no customer, order, payment, loyalty, staff credentials or private proof data into the reviewer schema. Observed stock is not a physical inventory approval.
5. Private environment, isolated review schema/runtime identity/uploads, original-media byte verification, restricted CUSTOMER reviewer, capacity/offsite backup and latest delta/recovery point approved.

## Artifact and environment

The workflow is build/test/package only: no SSH, VPS credentials, deploy or routing step. It publishes an age-encrypted runtime archive to the existing operator SSH PUBLIC recipient. No private key is read by the agent or CI. Operator decrypts privately; do not print the key or send it in chat. Keep the unencrypted runtime package private. Check ciphertext SHA-256 and the decrypted manifest's reviewed source SHA, compiled deploymentId, every file hash, Linux x64 platform and exact Node version.

Proposed runtime paths (currently NOT provisioned):

- `/srv/warkost-production/releases/<REVIEWED_SHA>` immutable; `current` symlink.
- Own user `warkostprod`, private `/etc/warkost/production-prelaunch.env`.
- MySQL loopback3306 schema `warkost_prelaunch_review`, separate least-privilege runtime identity. No grants on staging or Sandbox schemas.
- Own shared uploads/backups and session/OTP secrets. Never link staging's writable paths.
- Own loopback3003 service, no physical printer bridge registration, push keys absent, external Geoapify OFF. Payment mode disabled with all payment credentials/transport absent.
- Public application has no live checkout. Real Sandbox callback validation uses a different isolated runtime/DB/hostname, not this public process.

`check-prelaunch-artifact.mjs` is a read-only ExecStartPre gate. Normal `preflight.mjs` follows, and can create directory probes; do not describe that second command as read-only. Never use `start:staging` here: it migrates/bootstrap-writes automatically. Service does not run migrations. The template intentionally cannot pass with placeholders.

## Approval A: prepare origin, without routing cutover

Owner/Control Center must approve the exact SHA/digest, new account/directories/schema/environment, approved content import and service start. Stop if any safety/recovery gate is open.

1. Preserve current apex/www config, symlink target, certificate references and public asset directory in a private immutable change receipt. Do not change staging or Sandbox vhosts.
2. Install verified Linux release read-only; create only `.next/cache` as a dedicated writable runtime path. Provision the approved private environment and own reviewed DB/uploads. Generate fresh secrets locally; do not copy staging secrets. No demo seed. Verify schema038 and approved catalog/media on that isolated destination before starting workers.
3. Verify exact Node version, service hardening, filesystem ownership, available memory/storage and absence of ports/schema conflicts. Start only the proposed service after approval. Confirm its process environment without printing values, compiled `X-Warkost-Release`, loopback binding and ordering503 before any public routing.
4. Origin UAT on loopback tests all six roles,17 media URLs, private media denials/cache, login/logout/account, GPS consent/failure, map pin/saved address, server quote/radius, stock/print/realtime behavior using only approved isolated fixtures. No real payment/order. PUBLIC ordering remains503. A demo fixture flag must make production startup fail.

## Approval B: apex/www routing cutover

Only after Approval A evidence and separate explicit routing approval:

1. Replace the existing apex/www server block with `nginx.conf` at the existing vhost path. Do NOT enable a second conflicting server block. Certificate paths use the existing valid apex/www SAN certificate. Preserve exact old configuration for rollback. DNS already resolves to this VPS; no DNS modification proposed.
2. `nginx -t`; inspect all effective server_names/listen443/upstream/certificate paths. On failure restore the old config and STOP before reload.
3. Controlled Nginx reload. Use `curl --resolve` with normal chain/hostname verification for apex/www. Verify compiled release header, full application, canonical www redirect, prohibited demo/payment routes, private/API cache isolation, unbuffered authenticated SSE and ordering503. No `-k`.
4. Verify public desktop/mobile/iPhone, PWA/cache update, real-media MIME/bytes, HTTPS, role separation and reviewer limitations. Staging live200 and its previously approved health check must remain healthy. Readiness checks have write probes and require execution approval.
5. Capture timestamp, old/new config hashes, release/build manifest, health/security/browser receipts and rollback target. Production deployment is not permission to accept real orders.

## STOP and rollback

STOP for signature/restore gate not closed, digest/provenance mismatch, absent media, unexpected writer/credential, ordering accepted, nonreview DB, invalid TLS, conflicting vhost, failed staging health or unexpected resource pressure.

Before any routing change: stop only the new service if needed; existing public/staging remain untouched. After routing failure: restore the exact saved apex/www vhost, `nginx -t`, controlled reload and verify prior public HTTPS plus staging; stop only the new service. Preserve failed release, logs and review DB, never drop/recreate or import an old dump over a live database. Routing rollback does not roll back customer/order/payment data. If any unexpected transaction exists, isolate new writes and reconcile it before any database switch; do not erase it.

Schema038 is additive provider-attempt/callback/attention storage. No down migration is approved. Once a target is written, retain038 and all evidence; older application rollback requires a proved compatibility test on a clone, not deleting038 tables/ledger. Active staging remains the fallback until explicit retirement approval.

Certificate renewal uses the existing manual DNS authentication process; timer presence is not a successful renewal proof. Confirm operator challenge/renewal ownership before expiry. Never automate DNS changes without scoped access approval.

## Current decision

NO-GO for infrastructure execution and cutover until actual gates and Linux/origin receipts are complete. The existing catalog is retained solely as the rollback asset during migration; the release target is the complete existing application.
