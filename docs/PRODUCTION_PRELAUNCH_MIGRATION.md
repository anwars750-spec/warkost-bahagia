# Full application production migration — prepared 2 December 2026

Owner strategy replaces the temporary-catalog/staging-first target. The destination is the EXISTING complete application at https://warkostbahagia.com on the existing IDCloudHost VPS. Production-hosted pre-launch is separate from approval for real customer orders. No new application/repository or redesign.

## Source and actual infrastructure

Parent candidate: 36bb228f539b5e4a36050b4387af88fbab7669fb, PR19, based on e6e32227176092a7a605844b3eb5a8d1562cf26c. This local safety change needs its own final SHA and verification; parent test results are not results for this change.

Read-only VPS evidence 2026-12-02T12:43–12:45Z:

- Staging warkost-staging.service ACTIVE; /srv/warkost/app at e6e3222, tracked clean, BUILD_ID wtoVDhHPQVI6zAPL6zhyP. Build ID does not independently attest the compiled source. Live endpoint HTTP200. Ready was deliberately not called because checkReadiness creates/removes filesystem probes.
- Nginx syntax PASS. Domain apex/www currently serve the SAME static release /srv/warkost-public/releases/ccf0a7f504c9cc2f41c88148631b95e112cc3560436f5e5fb75170f20c21f8ba via /etc/nginx/conf.d/warkost-public-catalog.conf. This is the existing rollback asset, not the new product target.
- Apex/www public HTTPS200; origin TLS hostname/chain verification PASS, certificate expires 18 February2027. Existing certificate path /etc/letsencrypt/live/warkost-public-catalog/fullchain.pem. Never read/copy private-key contents.
- Local resolver reports A apex/www/staging=103.183.74.109, TTL900. No DNS change is necessary in the proposed routing cutover. Do not assume the former parking IP/TTL is still current.
- Staging uses /srv/warkost/storage/uploads (19 files,4330980 bytes), backup directory /srv/warkost/storage/backups/database. Do not share either writable directory with the new runtime.
- MySQL listening127.0.0.1:3306. Port3000 is currently exposed on0.0.0.0; new runtime must bind127.0.0.1 only. Changing existing staging binding/firewall needs separate approval.
- Nginx/MySQL ACTIVE; free disk about29.8GiB at audit. This is available capacity, not a proven backup/restore space budget or offsite backup.
- Proposed production service absent; no process on3003. The names below are proposals, not installed infrastructure.
- Historical Sandbox service failed after its2h runtime limit; port3002 not listening, checkout41d4787, different from candidate. Do not restart or deploy it without specific approval.

## Existing application inventory — preserve all modules

### Acceleration evidence, 2 December (successor to preparation SHA3eaaaba)

- Latest existing checkpoint `PR17-iebgeaiu` is also present in the operator's private D-drive quarantine. Read-only SQL metadata inspection proves47tables and ledger001–037 with all candidate checksums matching;038 absent. The dump includes CREATE DATABASE/USE of its source schema. A restore must therefore use a separately attested EMPTY INSTANCE, not merely select a different schema on an active instance. No restore/migration was executed.
- Historical `CP037-rhp65k7h` parity receipt was found offhost and matches both stored archive hashes:45tables/713rows, DDL/all-row/media parity PASS on25November. It explicitly holds037 and says external writer coverage not fully proven. This closes the historical receipt search, not the latest post037 clone→038 gate. Do not repeat the old16November search.
- Manager public menu mapping agrees exactly with the approved17-product snapshot for names, prices and original media paths. Three excluded products remain empty/demo and the sole banner is demo. No product/stock import or active-data edits were performed. Public menu GET invokes an idempotent initial-banner writer, so it must not be used again as a supposedly pure read-only probe against staging.
- Original approved business photo is preserved byte-for-byte in `public/warkost-business-location.webp`. Public contact uses the approved business number and only a dedicated public menu field; Owner settings remain protected. No price/radius/fee calculation changed.
- Proven media gap corrected locally: previously a guessed upload URL exposed an unpublished/private proof without ownership checks. Only explicitly published nonproof catalog/banner images are now public; unpublished previews/proofs require a real authorized session and private/no-store caching. Public product media stays anonymous. Regression tests cover role/ownership/header spoofing.
- Production reads cannot synthesize the demo banner. An empty approved banner list renders no invented fallback. Full application components and layout are retained.
- Versioned `ops/production-prelaunch` proposals and CI-only Linux packaging include compiled source identity, file checksums and runtime fail-closed assertions. They are not installed. Private SSH keys, database snapshots and runtime secrets are never CI inputs.
- Final test receipts must state the successor Git HEAD;3eaaaba's122/124 run is not a PASS for this successor. Local adjustments address the observed8second map deadline versus5second test timeout and the two-login role journey budget; business assertions remain.

Execution approvals, STOP conditions and rollback sequence: `ops/production-prelaunch/README.md`. No push, active database write, migration, service start or routing change is implied by this preparation.

| Area | Existing implementation | Release evidence/remaining gate |
|---|---|---|
| Customer, public menu, banners, categories, products, cart, account/OTP | app/page.js, CustomerStorefront and Customer* components; catalog/customer/auth APIs | Parent six-role browser receipt; retest same final source after safety change. Public menu must use Owner-approved Manager content, never scripts/seed.mjs. |
| Manager/catalog/pricing/media/stock/promo | lib/catalog.mjs, banners, promotions, product-badges, media and stock APIs | Preserve Manager work inherited from e6e3222; catalog/media allowlist and current approval at import. |
| Admin/cashier/order/status/cash settlement | Admin* components; domain, operations, cash-control/COD modules | Cashier is the existing ADMIN role/capability, not a seventh new role. Preserve stock effects/idempotency. |
| Kitchen | Kitchen* components, station status and queue APIs | Kitchen food-only; Admin ticket includes all items. No rerouting or ticket redesign. |
| Driver/pickup/delivery | delivery*, pickup*, COD settlement, delivery proof APIs | Radius and fees remain server-derived; preserve customer ownership and driver authorization. |
| Owner/reports/settings/staff | owner-* APIs, rbac.mjs, settings/reports | Reviewer is CUSTOMER only. Internal roles use separate approved accounts, never shared reviewer/admin credentials. |
| Loyalty/promo/vouchers | loyalty, promotion-engine, vouchers modules | Existing completion/uniqueness rules retained. No seed balances or real reward issuance in public review data. |
| Maps/address/delivery fee | Leaflet, bundled GeoJSON, CustomerLocation*; delivery/location APIs; geo-credit-brake | External Geoapify and proxy trust explicitly false; no map-triggered provider calls. GPS requires browser consent and valid HTTPS; device UAT remains distinct. |
| QRIS/Midtrans | separated signing/API scopes, durable intent, callbacks, independent reconciliation, attention/emergency switch | Actual Sandbox signature/callback and actual037→038 restore gate still BLOCKED; no Production keys/transport. |
| Print | print-queue, branding, capability profiles, secure Android bridge | Keep code; disable physical dispatch and revoke/omit bridge registration in public review DB. Simulated PRINTED is not paper evidence. Physical tablet/printer UAT PENDING. |
| Realtime/notifications/PWA | realtime, authenticated notifications/push APIs, instrumentation.js, public/sw.js | SSE must not be buffered/cached. Clear old-origin worker/cache migration safely; no staff/customer responses in public cache. Push/mail recipients confined to approved reviewers. |

These entries establish code presence and prior evidence, not current physical-device, payment-provider or production acceptance.

## Proven safety gap and minimal local correction

Parent createOrder accepts CASH independently of QRIS provider availability. The dynamic checkout action calls that function, so turning MIDTRANS_PRODUCTION_ENABLED off does not itself lock all new orders. No exploit against an active service was attempted.

- lib/release-mode.mjs: explicit prelaunch stops new orders. Production omission/invalid mode fails closed; real ordering needs BOTH release mode live and CUSTOMER_ORDERING_ENABLED=true. This is not approval to set either.
- Dedicated checkout route rejects before pickup-address preparation; dynamic checkout and shared createOrder enforce the same brake. Server policy does not rely on hiding UI.
- New provider-charge gate respects ordering lock. Signature validation, Get Status, callback evidence and settlement for existing intents remain unchanged. Never stop existing reconciliation simply to stop creation.
- Production public prelaunch preflight requires disabled payment mode, explicit false transport/Production/Geo flags, separate MySQL configuration, and absence of payment/Geo secrets and fixture bootstraps. Existing staging and isolated UAT behavior stays available outside prelaunch.
- No changes to schema, price, delivery formula, stock, role capabilities, provider signature formula, storefront design or existing catalog content.

## Target topology — approval required before creation

1. Same repository/full Next.js application, immutable Linux build of final reviewed SHA under /srv/warkost-production/releases/<FINAL_SHA>; current symlink; own production service bound127.0.0.1:3003. Do not execute start:staging: it runs migrations and bootstrap automatically.
2. Public application uses its own approved MySQL REVIEW schema and separate runtime identity/uploads/session/OTP secrets, never the active staging schema or the historical two-payment evidence database. Import ONLY verified catalog/business settings/public media and limited reviewer accounts; no raw customer/order/payment rows in reviewer data. Do not run demo seed. All role modules remain in the same build.
3. Genuine Sandbox validation uses another approved isolated runtime + isolated DB/clone, restricted to operator/reviewer, its own Sandbox credentials. Do not permit public anonymous/guest order creation there. Public production-hosted runtime has NO Sandbox or Production credentials. Do not weaken midtransConfiguration's isolated-uat requirement to use Sandbox on the public process.
4. Prepare an eventual real Production schema independently under explicit data-transfer approval. Review/test payments and fixtures must not be promoted as real business records. Public prelaunch can switch to that schema only through a separately reviewed data cutover, still with orders locked.
5. Existing staging remains ACTIVE, unchanged and available as fallback until a later explicit retirement approval. Existing public static files/certificate remain intact; final route serves the complete app.

## Critical execution path and approval checkpoints

1. NOW: privately compare existing Dashboard SANDBOX Signature Secret with the already-found original body using the reviewed hidden-input operator command. Return only boolean metadata. No rotation or raw input in chat.
2. After signing scope is proved: approve a SPECIFIC isolated callback runtime/DB and read-only status access; prepare exact final SHA/build/config attestation. Test original valid callback2xx, invalid401, independent matching settlement and replay/concurrency one effect set. Keep two historical evidence payments untouched. No new charge/real transaction.
3. Reuse actual checkpoints found: CP037-rhp65k7h23Nov; M037-om1z6y3825Nov; latest PR17-iebgeaiu29Nov. Stored manifests attest integrityPASS. This audit read manifest metadata only, not dumps and not a new restore. Latest PR17 is the primary candidate recovery source subject to current delta validation; earlier CP037 manifests explicitly say037 had not yet been applied at backup.
4. DBA confirms which latest checkpoint has ledger001–037 and its recovery point, private restore receipt/offsite copy and deltas since capture. Existing archive integrity is not the actual clone gate. Do not repeat the closed16Nov receipt search or create duplicate backups just to fill a report.
5. Request explicit approval for disposable MySQL8 restore, approved target identities/EMPTY, egress disabled, workers not started. Restore actual approved checkpoint with baseline-compatible tools; verify001–037 checksums, schema/data/media parity. Apply ONLY038 on clone, verify038 checksum, preserved001–037, unchanged existing business data/schema, rerun noDDL, upgraded clone backup/restore parity. A synthetic CI fixture does not substitute for this.
6. Build/verification: full unit, six-role desktop/mobile/WebKit and provider fixture regression at ONE final source SHA; Linux build embeds release SHA and source/lockfile/migration checksum manifest. Verify Node24 and exact npm lock, runtime health/security gates. Local Windows build is not proof of a Linux deployment artifact.
7. Submit concrete infrastructure approval: exact candidate/artifact digest, new user/schema/paths/service/port, measured capacity and recovery point, private environment/offsite destination, egress and review accounts, current public-vhost backup, clone038 receipt, origin UAT and rollback receipts. No DNS change proposed. Approval must identify DB creation/import and runtime start separately from routing cutover.
8. After approval, provision only NEW resources; restore/import only approved new schemas; apply approved migrations ONLY there. Keep staging unchanged. Start loopback runtime and verify without public routing. Stage public Nginx replacement at a private path; test the whole proposed config for duplicates/cert/SNI/body limits/SSE/cookies. Do not add a competing apex/www server block alongside the existing one.
9. Before public routing, validate with a temporary isolated Nginx test listener/network namespace and existing public certificate after approval; never disable certificate checking. Check both hostnames using curl --resolve, login/roles/media/maps and backend ordering503/no side effects; invalid payment401/404; Production/Geo/physical print OFF; no sensitive public APIs.
10. Obtain explicit CUTOVER approval. Atomically replace ONLY /etc/nginx/conf.d/warkost-public-catalog.conf with approved full-app vhost, nginx -t then controlled reload. Validate apex/www TLS, source/build identity, all approved media, six roles with limited access, no anonymous internal data, backend ordering lock, no external Geo or Production provider access. Check staging before/after, report timestamps. If any gate fails, restore exact saved public vhost, nginx -t/reload, and verify old route. No database rollback or deletion.
11. Review-ready means full app public HTTPS with approved catalog/business identity and limited reviewer Customer access, orders still locked. It does not mean Midtrans approved, Production QRIS enabled, physical printer accepted, or Official Go-Live.

## Recovery and rollback without transaction loss

- Before execution, budget DB dump + isolated restore + upgraded restore + uploads copies + Linux release + reserve. Measured disk free alone is insufficient; confirm DB size/engines/target and encrypted off-host capacity privately.
- Reuse verified actual checkpoint where still relevant. If current delta cannot be covered, request a separately approved coordinated checkpoint: freeze/drain EVERY staging writer and external job, establish zero in-flight mutations, consistent DB/uploads capture with timestamp/manifest/SHA256, immutable private archive, encrypted off-host copy, isolated restore/parity, resume operational checks. Do not freeze Public Catalog or unrelated Sandbox. No claim of zero downtime: writer pause and recovery time require measurement/operator window.
- Restore only to new empty approved schemas/instances. Preserve original dumps, media, signatures and payment evidence privately; never include these in the migration preparation ZIP.
- Migration038 is additive. Do NOT reapply037, drop038 tables, rewrite ledger checksums, restore over newer orders, reset payment statuses or manufacture replacement orders.
- Code/routing rollback preserves data. First stop new creation. Leave callbacks/reconciliation available for any real provider intent until drained. A simulation-only staging build cannot reconcile provider payments. Select an approved compatible reconciliation process or stop rollback and escalate.
- Prelaunch creates no real orders, so a routing rollback can use the preserved original public vhost while debugging; it is recovery only, not a proposal to retain a temporary catalog as the destination. Internal approval can route to a tested compatible full-app predecessor instead.
- If writes somehow occur after a checkpoint: retain both DBs, authoritative transaction evidence and delta; reconcile/forward-repair before resuming. Recovery-point restore over later transactions is forbidden without an approved merge/reconciliation plan.

## STOP conditions

Any wrong schema/host/role, nonempty restore target, ledger mismatch, incomplete media, unaccounted delta, insufficient space/offsite evidence, production credential present, external Geo enabled, new order accepted in prelaunch, internal data visible to reviewer/guest, duplicate server_name, wrong SNI certificate, unproved runtime SHA, callback validation failure, missing consent for actual change or degraded staging => STOP / no cutover.

## Evidence and remaining blockers

Local ignored packet .uat/production-migration-02dec contains sanitized current VPS receipts and an approval-only Nginx/service/environment proposal. No executable installer is provided that could bypass the gates.

Required actual evidence remains: Sandbox signing-secret comparison; approved isolated genuine callback2xx/idempotency receipt at reviewed SHA; actual latest001–037 clone→038 restore/parity receipt; current recovery-point/delta/offsite receipt; production prelaunch infrastructure and limited reviewer account approvals; Linux/runtime attestation and origin UAT. Physical printing/PWA device checks remain separate operational gates. NO-GO for deployment until these security/recovery gates and impact approvals are closed.

Official sources checked2Dec2026: https://docs.midtrans.com/docs/access-keys (API authentication and signature scopes), https://nextjs.org/docs/app/guides/self-hosting (reverse proxy and runtime deployment), https://nginx.org/en/docs/http/ngx_http_proxy_module.html (proxy headers, caching and buffering).
