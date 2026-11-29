// Reuses the 15-Nov bounded stdin/offline diagnostic. No network, DB or file writes.
// Only original Sandbox notification JSON may enter stdin; only metadata leaves stdout.
import { verifyMidtransSignature } from "../lib/midtrans-sandbox.mjs";

async function main() {
  let bytes = 0;
  const chunks = [];
  for await (const chunk of process.stdin) {
    bytes += chunk.byteLength;
    if (bytes > 64 * 1024) throw Error("INPUT_TOO_LARGE");
    chunks.push(chunk);
  }
  let data;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw Error("INVALID_JSON");
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw Error("EXPECTED_OBJECT");
  const api = process.env.MIDTRANS_SANDBOX_SERVER_KEY;
  const signing = process.env.MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY;
  const merchant = process.env.MIDTRANS_SANDBOX_MERCHANT_ID;
  const strings = ["order_id", "status_code", "gross_amount"].every(
    (k) => typeof data[k] === "string",
  );
  const signatureMatch = verifyMidtransSignature(data, {
    signatureKey: signing,
  });
  const legacyMatch = verifyMidtransSignature(data, { signatureKey: api });
  const merchantMatch =
    typeof merchant === "string" &&
    merchant.length > 0 &&
    data.merchant_id === merchant;
  console.log(
    JSON.stringify({
      source: "operator_original_notification_NOT_http_retry",
      network: false,
      databaseWrites: false,
      signedFieldsAreOriginalStrings: strings,
      apiKeyPresent: Boolean(api),
      signatureSecretPresent: Boolean(signing),
      keysAreDistinct: Boolean(api && signing && api !== signing),
      signatureMatchesSignatureSecret: signatureMatch,
      signatureMatchesLegacyServerKey: legacyMatch,
      merchantMatches: merchantMatch,
      result:
        signatureMatch && merchantMatch
          ? "SIGNATURE_SECRET_MATCH"
          : legacyMatch && merchantMatch
            ? "LEGACY_MATCH_REQUIRES_EXPLICIT_SCOPE_CONFIRMATION"
            : "NOT_VERIFIED",
      officialCallbackHttpGate:
        "PENDING_UNTIL_SEPARATELY_APPROVED_REAL_ENDPOINT_TEST",
    }),
  );
  if (!(signatureMatch && merchantMatch)) process.exitCode = 1;
}
main().catch(() => {
  console.log(
    JSON.stringify({
      result: "CANNOT_DIAGNOSE",
      reason: "INPUT_INVALID_OR_TOO_LARGE",
    }),
  );
  process.exitCode = 2;
});
