# Midtrans QRIS readiness â€” Issue 18

Baseline: e6e32227176092a7a605844b3eb5a8d1562cf26c. Separate branch; no staging/VPS/config/database operation. Production and transport flags default OFF. Real Sandbox callback and Production acceptance are PENDING; fixture success does not close either gate.

## Source traceability

Historical reference: origin/diagnostic/midtrans-sandbox-signature-20261115, common ancestor 513aaa4b97c0a28a21d816a6b5616a47a2952314. It is 8 commits ahead/38 behind this baseline. No merge/cherry-pick was used.

| Historical work | Treatment on accepted RC |
|---|---|
| 844d905: midtrans-sandbox.mjs | Reused Core API charge/status/QR transport, exact-string SHA512, strict observation matching, Jakarta settlement time conversion. Added explicit API/signing key separation, environment gates and bounded JSON. Historical filename retained; configuration now selects a fixed Sandbox or Production origin. |
| 844d905: reconciliation | Reused durable intent, due lease/backoff, independent Get Status, callback evidence, Owner/Admin attention and emergency creation switch. Strengthened at-most-one automatic POST, provider-scoped operations and response authentication. |
| 844d905: payments/domain | Ported only intent and observation functions onto accepted core. Existing price/delivery/stock/loyalty/print logic reused. No historical replacement of domain, UI or printer files. |
| 41d4787 | Preserved exact original order_id/status_code/gross_amount strings before business validation; no decimal normalization or signature bypass. |
| f779174/bfa518d/1c176e4/c3dff25 | Reused bounded stdin diagnostic design and original Dashboard notification procedure; report now compares separate signing/API scopes using booleans only. No alternate-spelling acceptance. |
| a820867/609b1b9 | Excluded: accepted RC already contains newer ticket/bridge routing. Admin all items and Kitchen food-only remain unchanged. |
| Historical tests/fixtures | Reused ten payment cases, corrected expected two-station jobs against accepted RC, added HTTP/concurrency/key separation/ambiguity/refund cases. No assertion weakening. |

## 401 diagnosis: confirmed vs still unknown

Confirmed source defect for a separate-key account: old verifyMidtransSignature appended config.serverKey. Current Access Keys documentation says the Signature Secret Key verifies HTTP notifications **and API response** signatures; API Server Key authenticates API calls. The older webhook reference still describes the legacy ServerKey formula. These documents must be reconciled for the merchant's actual key scope.

The formula remains SHA512(original order_id string + original status_code string + original gross_amount string + applicable signing secret), with constant-time comparison. New accounts default to signature-secret mode; absent signing secret fails closed. Explicit legacy-server-key mode exists only for an account privately confirmed to use the legacy scheme. There is no automatic second-key fallback and no use of Client Key.

Fixture proves: same exact body signed by separate signing key fails under old API-key verification and passes new verification; API-key-signed body returns 401 under default policy. Valid signed fixture goes through actual HTTP handler =>200, independent signed Get Status, then one set of effects. Exact .00/.0/integer differences remain significant.

**Not proven for Warkost's historical callbacks:** which signing key Midtrans actually used, exact unchanged request body, runtime key selection, historical upstream response. Operator explicitly reported these have not yet been checked. No genuine callback PASS/200 is claimed. Previous 401 from an empty object is expected rejection, not proof of a provider fault.

## Runtime gates and credentials

Existing simulation mode is preserved. New modules are server-only; no Client Key or provider secret reaches browser/API output.

- PAYMENT_PROVIDER_MODE: simulation (existing), midtrans-sandbox or midtrans-production.
- MIDTRANS_TRANSPORT_ENABLED=false by default. This is a master transport gate, not the emergency creation switch.
- Sandbox requires DEPLOYMENT_ENV=isolated-uat and its own MIDTRANS_SANDBOX_SERVER_KEY, SIGNATURE_SECRET_KEY, MERCHANT_ID, SIGNATURE_MODE (prefix MIDTRANS_SANDBOX_ for all).
- Production additionally requires DEPLOYMENT_ENV=production and MIDTRANS_PRODUCTION_ENABLED=true, plus separate MIDTRANS_PRODUCTION_* credentials. Copying configured Sandbox keys or a Sandbox-prefixed API key is rejected. This document does not authorize setting flags true or inserting real keys.
- Per-environment SIGNATURE_MODE defaults signature-secret; legacy-server-key must be explicitly selected after private account confirmation. No auto-detection or fallback.
- Fixed API hosts only: api.sandbox.midtrans.com or api.midtrans.com; HTTPS, Basic API-key auth, redirect:error, 5-second request deadline, <=64KiB JSON /512KiB PNG. Untrusted action URLs never determine the QR download host.
- Creation also requires Owner setting midtrans_qris_new_enabled=true (default false). Owner can stop new QRIS via authenticated same-origin operations API. This leaves notifications/Get Status/QR for existing transactions active while transport/config remains valid.
- Health checks require tracking/evidence/attention schema only when a provider is explicitly configured. Missing migration is a failed readiness gate.

## Durable state, status mapping and limitations

Order/payment/reference/tracking/stock reservation are committed together before any network operation. Existing checkout idempotency key is mandatory at HTTP boundary. A worker claims a 30-second due lease; it checks status first. The durable charge_attempted_at compare-and-set grants at most one automatic charge POST for each intent. Idempotency-Key is sent but safety does not assume QRIS honors it. If the process crashes after recording intent or charge response is lost, later 404 does not permit another POST: retain intent/reservation and CHARGE_UNCONFIRMED attention. Status reads use 10s pre-expiry/5min post-expiry backoff; unresolved after two days remains an hourly attention case. No automatic replacement order.

Webhook signature, merchant, order, transaction, whole IDR amount, currency, QRIS method/fraud and local provider all must match. Callback evidence commits before provider verification/side effects. Get Status must authenticate with API key **and** have the selected signing-key signature and matching identity. Signed callback alone never sets PAID. If status lags signed settlement, return503 and preserve evidence for reconciliation.

Only settlement can activate QRIS. pending never fulfills. expire maps EXPIRED; deny/cancel/failure map FAILED only from pending. PAID never regresses on stale pending/expiry. Refund/partial_refund produce actionable PROVIDER_REFUND attention and do not automatically unwind stock/loyalty/fulfillment. Actual refund execution is not implemented/authorized here. Browser redirects are not payment proof.

Settlement at/after local expiry, cancelled/failed state conflicts, invalid timestamp, merchant/transaction mismatch and DB failures cannot silently resurrect an order. Late settlement records Owner/Admin attention with safe provider reference, amount and settlement time; no replacement/order effects. Payment row lock, unique provider events and existing stock/print/loyalty uniqueness keep effects transactional and idempotent. Audit/attention stores normalized non-secret evidence only, not raw body/signature/keys/customer payload.

Operations: GET /api/payment/midtrans/operations (Admin/Owner). POST same route for Owner set-new-payments, Admin/Owner review or reconcile existing attention case. Cookie authentication and existing same-origin checks apply; bearerless webhook is separately authenticated by signature. New QR endpoint /api/payment/midtrans/qr requires owning Customer and pending payment. Responses no-store. Reconciliation publishes existing realtime after commit; failures do not undo authoritative effects.

## Schema and migration release gate

Additive proposed **038_midtrans_qris_readiness.sql**: tracking, sanitized callback evidence, attention and default-OFF setting. payments already has provider VARCHAR(40), unique reference, stock/print/event schema; no existing enums rewritten. SQLite bootstrap mirrors the three tables for isolated fixtures. Files/checksums 001â€“037 remain unchanged.

No migration is executed on an active environment. CI uses a mandatory EMPTY disposable MySQL8 schema on127.0.0.1 with a fixed fixture-only name; applies001â€“036 and038, deliberately **does not run037**, checks038 ledger/checksum and exercises real row locks/JSON/side effects. This is not staging migration/backup evidence.

Before any separately approved038 deployment: refresh CP037 recovery point/write freeze policy as needed, backup DB/media and isolated restore/parity, compare ledger and038 checksum, then migration under operator approval. Rollback code with creation OFF; preserve all038 tables, callbacks, pending payment intents and attention. Never drop tables, restore over newer transactions or reset payments to make rollback pass. Active provider transactions require reconciliation-capable process during rollback. Older simulation-only RC is not sufficient to reconcile provider payments; keep an approved reconciliation service/code until drained.

## Safe operator evidence still required

No commands below authorize live retry, credential change, API call, database write or deployment.

1. Privately inspect **Sandbox** Dashboard > Settings > Access Keys: identify Signature Secret Key vs API Server Key and merchant/environment. Do not regenerate keys simply to test. Verify runtime/file identity under approved secret handling without printing values.
2. Obtain exact original HTTP notification through Dashboard > Settings > Configuration > See History > HTTP > Details > Request Body. Do not retype, normalize, paste in chat/GitHub, or substitute Get Status JSON. Secure temporary input stays outside repository.
3. In a private reviewed copy, load existing Sandbox credentials through approved private environment handling. Run offline: node scripts/diagnose-midtrans-signature.mjs < /private/original-notification.json . It performs no network/DB/file writes. Share only the JSON booleans/enums; no identifiers, signatures, keys or customer data.
4. A signing-secret MATCH is diagnostic evidence only. Real endpoint200/invalid401 and independent settlement, replay/no duplicate effects need a separately approved isolated Sandbox callback test. Do not retry/change current UAT service here. If both key scopes fail, escalate safe field types, exact-string-preserved flag, merchant/environment/runtime MATCH booleans and official documentation conflict to Midtrans.
5. Midtrans must confirm Production merchant/QRIS acquirer/channel availability, API key Core permissions/expiry, signing scope and environment-specific credentials. Sandbox success cannot prove Production enrollment.
6. Owner/Control Center must separately approve deployment/migration, genuine Sandbox UAT, monitored paid pilot, Production flag enablement, operational refund procedure and monitoring/recovery. No real charge or activation is authorized by Issue18 implementation.

## Verification

Run npm test and production build, full six-role desktop/mobile regression with simulation+physical print OFF, dedicated tests/payment-browser fixture suite, and disposable MySQL CI. Provider network calls in tests are injected fixtures; no genuine credentials or paid API calls. Keep test receipt tied to final SHA; do not report genuine callback acceptance from mocks.

Official references checked29Nov2026:
- [Access Keys: separate Signature Secret Key](https://docs.midtrans.com/docs/access-keys)
- [Notifications: original fields, legacy formula, Get Status, retries](https://docs.midtrans.com/docs/https-notification-webhooks)
- [QRIS Core API](https://docs.midtrans.com/reference/qris)
- [Production account/environment separation](https://docs.midtrans.com/docs/switching-to-production-mode)


Browser regression also reproduced a baseline defect: checkout useRef lost the idempotency key after a lost response + reload. Recovery now stores only a SHA256 payload fingerprint and random UUID in per-Customer session storage, before network I/O; successful response clears the matching key. No cart, address, note or credential is persisted in this metadata. Blocked/unwritable storage stops checkout before POST. Same-payload reload is replayed; deliberate changed payload creates a new intent. This is a safety fix, not a new checkout feature.
