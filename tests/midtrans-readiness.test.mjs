import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  midtransConfiguration,
  verifyMidtransSignature,
  getMidtransStatus,
  chargeMidtrans,
} from "../lib/midtrans-sandbox.mjs";
import {
  signedMidtrans,
  fixtureMerchant,
} from "./helpers/midtrans-fixture.mjs";

const apiKey = "fixture-api-" + crypto.randomUUID();
const signingKey = "fixture-signature-" + crypto.randomUUID();
const env = {
  PAYMENT_PROVIDER_MODE: "midtrans-sandbox",
  DEPLOYMENT_ENV: "isolated-uat",
  DATABASE_PATH: "/fixture-only/db.sqlite",
  MIDTRANS_TRANSPORT_ENABLED: "true",
  MIDTRANS_SANDBOX_SERVER_KEY: apiKey,
  MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY: signingKey,
  MIDTRANS_SANDBOX_MERCHANT_ID: fixtureMerchant,
};
const config = midtransConfiguration(env);
const original = {
  order_id: "WB-SB-" + crypto.randomUUID(),
  status_code: "200",
  gross_amount: "22000.00",
  merchant_id: fixtureMerchant,
  transaction_id: crypto.randomUUID(),
  currency: "IDR",
  payment_type: "qris",
  transaction_status: "settlement",
};

test("separate API and Signature Secret keys reproduce legacy 401 cause without any fallback", () => {
  const body = signedMidtrans(original, signingKey);
  assert.equal(verifyMidtransSignature(body, config), true);
  assert.equal(verifyMidtransSignature(body, { signatureKey: apiKey }), false);
  assert.equal(verifyMidtransSignature(body, { serverKey: apiKey }), false);
  assert.equal(
    verifyMidtransSignature(signedMidtrans(original, apiKey), config),
    false,
  );
  for (const value of [22000, "22000", "22000.0", "22000.0000"])
    assert.equal(
      verifyMidtransSignature({ ...body, gross_amount: value }, config),
      false,
    );
});

test("transport/production gates default OFF and credential scopes cannot silently mix", () => {
  assert.equal(midtransConfiguration({}), null);
  for (const patch of [
    { MIDTRANS_TRANSPORT_ENABLED: "false" },
    { MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY: "" },
    { MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY: apiKey },
    { MIDTRANS_SANDBOX_SIGNATURE_MODE: "auto" },
    { DEPLOYMENT_ENV: "staging" },
    { DEPLOYMENT_ENV: "production" },
  ])
    assert.equal(midtransConfiguration({ ...env, ...patch }), null);
  const prod = {
    ...env,
    PAYMENT_PROVIDER_MODE: "midtrans-production",
    DEPLOYMENT_ENV: "production",
    MIDTRANS_PRODUCTION_SERVER_KEY: "fixture-prod-api-" + crypto.randomUUID(),
    MIDTRANS_PRODUCTION_SIGNATURE_SECRET_KEY:
      "fixture-prod-signing-" + crypto.randomUUID(),
    MIDTRANS_PRODUCTION_MERCHANT_ID: "PRODUCTION_FIXTURE",
  };
  assert.equal(midtransConfiguration(prod), null);
  const prepared = midtransConfiguration({
    ...prod,
    MIDTRANS_PRODUCTION_ENABLED: "true",
  });
  assert.equal(prepared.origin, "https://api.midtrans.com");
  assert.equal(prepared.provider, "MIDTRANS_PRODUCTION");
  assert.equal(
    midtransConfiguration({
      ...prod,
      MIDTRANS_PRODUCTION_ENABLED: "true",
      MIDTRANS_PRODUCTION_SERVER_KEY: apiKey,
    }),
    null,
  );
  // A legacy account must be deliberately configured and privately verified; not an automatic fallback.
  const legacy = midtransConfiguration({
    ...env,
    MIDTRANS_SANDBOX_SIGNATURE_MODE: "legacy-server-key",
  });
  assert.equal(
    verifyMidtransSignature(signedMidtrans(original, apiKey), legacy),
    true,
  );
});

test("Get Status validates signing scope; fixed origin, Basic API credential, timeout, no redirects", async () => {
  let calls = 0;
  const fetcher = async (url, options) => {
    calls++;
    assert.equal(new URL(url).origin, config.origin);
    assert.equal(options.redirect, "error");
    assert.ok(options.signal instanceof AbortSignal);
    assert.equal(
      options.headers.Authorization,
      "Basic " + Buffer.from(apiKey + ":").toString("base64"),
    );
    return Response.json(signedMidtrans(original, signingKey));
  };
  assert.equal(
    (await getMidtransStatus(config, original.order_id, fetcher)).kind,
    "observed",
  );
  assert.equal(calls, 1);
  assert.equal(
    (
      await getMidtransStatus(config, original.order_id, async () =>
        Response.json(signedMidtrans(original, apiKey)),
      )
    ).kind,
    "invalid",
  );
  assert.equal(
    (
      await getMidtransStatus(
        config,
        original.order_id,
        async () => new Response("x".repeat(65537)),
      )
    ).kind,
    "invalid",
  );
  assert.equal(
    (
      await getMidtransStatus(config, original.order_id, async () => {
        throw Error("timeout");
      })
    ).kind,
    "retry",
  );
  assert.equal(
    (await getMidtransStatus(config, "../../foreign", fetcher)).kind,
    "invalid",
  );
  assert.equal(calls, 1);
});

test("production adapter is exercised only by an injected mock and does not use sandbox credentials", async () => {
  const prod = midtransConfiguration({
    ...env,
    PAYMENT_PROVIDER_MODE: "midtrans-production",
    DEPLOYMENT_ENV: "production",
    MIDTRANS_PRODUCTION_ENABLED: "true",
    MIDTRANS_PRODUCTION_SERVER_KEY: "fixture-production-api-123456",
    MIDTRANS_PRODUCTION_SIGNATURE_SECRET_KEY:
      "fixture-production-signing-123456",
    MIDTRANS_PRODUCTION_MERCHANT_ID: "PROD_FIXTURE",
  });
  let called = 0;
  const result = await chargeMidtrans(
    prod,
    {
      transaction_reference: "WB-PR-" + crypto.randomUUID(),
      amount: 25000,
      created_at: "2026-11-29 00:00:00",
      expires_at: "2026-11-29 00:10:00",
    },
    async (url, options) => {
      called++;
      assert.equal(url, "https://api.midtrans.com/v2/charge");
      assert.equal(
        options.headers.Authorization,
        "Basic " + Buffer.from(prod.serverKey + ":").toString("base64"),
      );
      return Response.json({ status_code: "404" }, { status: 404 });
    },
  );
  assert.equal(called, 1);
  assert.equal(result.kind, "missing");
});

test("offline diagnostic outputs only booleans/enums; keys, original fields, signature and customer data never leave stdout", () => {
  const body = signedMidtrans(
    {
      ...original,
      customer_details: { email: "private-customer@example.test" },
    },
    signingKey,
  );
  const run = (input, patch = {}) =>
    spawnSync(process.execPath, ["scripts/diagnose-midtrans-signature.mjs"], {
      input,
      encoding: "utf8",
      env: { ...process.env, ...env, ...patch },
    });
  const result = run(JSON.stringify(body));
  assert.equal(result.status, 0);
  const receipt = JSON.parse(result.stdout);
  assert.equal(receipt.signatureMatchesSignatureSecret, true);
  assert.equal(receipt.signatureMatchesLegacyServerKey, false);
  assert.equal(
    receipt.officialCallbackHttpGate,
    "PENDING_UNTIL_SEPARATELY_APPROVED_REAL_ENDPOINT_TEST",
  );
  for (const secret of [
    apiKey,
    signingKey,
    body.signature_key,
    body.order_id,
    body.transaction_id,
    body.gross_amount,
    "private-customer@example.test",
  ])
    assert.ok(!result.stdout.includes(secret));
  assert.equal(result.stderr, "");
  assert.equal(run("{").status, 2);
  assert.equal(run("x".repeat(65537)).status, 2);
  assert.equal(
    run(JSON.stringify(body), { MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY: apiKey })
      .status,
    1,
  );
});
