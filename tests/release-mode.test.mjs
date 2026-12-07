import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import {
  newCustomerOrdersEnabled,
  prelaunchConfigurationErrors,
} from "../lib/release-mode.mjs";

test("public prelaunch configuration refuses unsafe flags, borrowed credentials and fixture bootstraps", () => {
  const env = {
    DEPLOYMENT_ENV: "production",
    WARKOST_RELEASE_MODE: "prelaunch",
    CUSTOMER_ORDERING_ENABLED: "false",
    MIDTRANS_TRANSPORT_ENABLED: "false",
    MIDTRANS_PRODUCTION_ENABLED: "false",
    GEOLOCATION_EXTERNAL_ENABLED: "false",
    GEOLOCATION_TRUST_PROXY: "false",
    PAYMENT_PROVIDER_MODE: "disabled",
    DATABASE_URL: "mysql://fixture:fixture@127.0.0.1/fixture_only",
  };
  assert.deepEqual(prelaunchConfigurationErrors(env), []);
  for (const name of [
    "CUSTOMER_ORDERING_ENABLED",
    "MIDTRANS_TRANSPORT_ENABLED",
    "MIDTRANS_PRODUCTION_ENABLED",
    "GEOLOCATION_EXTERNAL_ENABLED",
    "GEOLOCATION_TRUST_PROXY",
  ])
    for (const value of [undefined, "true", "FALSE"])
      assert.ok(
        prelaunchConfigurationErrors({ ...env, [name]: value }).some(
          (message) => message.startsWith(name),
        ),
      );
  for (const mode of [
    undefined,
    "simulation",
    "midtrans-sandbox",
    "midtrans-production",
  ])
    assert.ok(
      prelaunchConfigurationErrors({ ...env, PAYMENT_PROVIDER_MODE: mode })
        .length,
    );
  for (const name of [
    "MIDTRANS_SANDBOX_SERVER_KEY",
    "MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY",
    "MIDTRANS_PRODUCTION_SERVER_KEY",
    "MIDTRANS_PRODUCTION_SIGNATURE_SECRET_KEY",
    "GEOAPIFY_API_KEY",
    "SEED_DEMO_PASSWORD",
    "STAGING_UAT_PASSWORD",
    "CUSTOMER_AUTH_FIXTURE_DIRECTORY",
    "WARKOST_MIDTRANS_FIXTURE_SETTLEMENT_FILE",
    "WARKOST_RELEASE_SECURITY_FIXTURE_FILE",
    "RELEASE_SECURITY_FIXTURE",
  ])
    assert.ok(
      prelaunchConfigurationErrors({ ...env, [name]: "fixture-only" }).some(
        (message) => message.startsWith(name),
      ),
    );
  assert.ok(
    prelaunchConfigurationErrors({ ...env, DATABASE_PATH: "/fixture/db" })
      .length,
  );
  assert.ok(
    prelaunchConfigurationErrors({ ...env, DATABASE_URL: undefined }).length,
  );
});

test("production ordering is closed until both explicit live approvals are configured", () => {
  for (const mode of [undefined, "", "prelaunch", "unknown", "LIVE", " live"])
    for (const enabled of [undefined, "false", "true"])
      assert.equal(
        newCustomerOrdersEnabled({
          DEPLOYMENT_ENV: "production",
          WARKOST_RELEASE_MODE: mode,
          CUSTOMER_ORDERING_ENABLED: enabled,
        }),
        false,
      );
  for (const enabled of [undefined, "false", "TRUE", "1"])
    assert.equal(
      newCustomerOrdersEnabled({
        DEPLOYMENT_ENV: "production",
        WARKOST_RELEASE_MODE: "live",
        CUSTOMER_ORDERING_ENABLED: enabled,
      }),
      false,
    );
  assert.equal(
    newCustomerOrdersEnabled({
      DEPLOYMENT_ENV: "production",
      WARKOST_RELEASE_MODE: "live",
      CUSTOMER_ORDERING_ENABLED: "true",
    }),
    true,
  );
});

test("prelaunch remains closed even when a provider or ordering flag is enabled; existing UAT is unchanged", () => {
  for (const deployment of [
    undefined,
    "demo",
    "staging",
    "isolated-uat",
    "production",
  ]) {
    assert.equal(
      newCustomerOrdersEnabled({
        DEPLOYMENT_ENV: deployment,
        WARKOST_RELEASE_MODE: "prelaunch",
        CUSTOMER_ORDERING_ENABLED: "true",
        MIDTRANS_PRODUCTION_ENABLED: "true",
      }),
      false,
    );
    if (deployment !== "production")
      assert.equal(
        newCustomerOrdersEnabled({ DEPLOYMENT_ENV: deployment }),
        true,
      );
  }
});

// Actual domain/SQLite interaction: a disabled provider alone must not be the
// ordering brake. CASH bypasses QRIS configuration in the existing domain.
process.env.DATABASE_URL = "";
process.env.DATABASE_PATH = path.join(
  mkdtempSync(path.join(tmpdir(), "warkost-prelaunch-")),
  "test.db",
);
process.env.NODE_ENV = "test";
process.env.DEPLOYMENT_ENV = "demo";
process.env.PAYMENT_PROVIDER_MODE = "simulation";
const { db } = await import("../lib/db.mjs");
const { createOrder, assertCustomerOrderingEnabled } =
  await import("../lib/domain.mjs");
const { midtransNewPaymentsEnabled } =
  await import("../lib/payment-provider.mjs");
const { ensurePickupAddress } = await import("../lib/pickup.mjs");
const database = db();
database.exec(`
  INSERT INTO users(id,name,email,password_hash,role) VALUES(1,'Reviewer','reviewer@example.test','x','CUSTOMER');
  INSERT INTO categories(id,name) VALUES(1,'Fixture');
  INSERT INTO products(id,category_id,name,price,stock_quantity,prep_station) VALUES(1,1,'Fixture',25000,100,'KITCHEN');
  INSERT INTO addresses(id,user_id,label,detail,latitude,longitude) VALUES(1,1,'Fixture','Fixture',0,0);
  INSERT INTO settings(key,value) VALUES('business_latitude','0'),('business_longitude','0');
`);
const customer = { id: 1, role: "CUSTOMER" };
const pickup = await ensurePickupAddress(customer.id);
const input = (method) => ({
  method,
  addressId: pickup.id,
  fulfillmentType: "PICKUP",
  items: [{ productId: 1, quantity: 1 }],
  idempotencyKey: crypto.randomUUID(),
});
const counts = () =>
  Object.fromEntries(
    [
      "orders",
      "payments",
      "stock_reservations",
      "stock_movements",
      "print_jobs",
      "loyalty_transactions",
    ].map((table) => [
      table,
      database.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n,
    ]),
  );

test("prelaunch blocks CASH/QRIS, Pickup/Delivery and guest at domain boundary before any effects", async () => {
  process.env.WARKOST_RELEASE_MODE = "prelaunch";
  const before = counts();
  for (const method of ["CASH", "QRIS"])
    for (const fulfillmentType of ["PICKUP", "DELIVERY"])
      for (const user of [
        customer,
        { ...customer, email: "guest-test@guest.warkost.invalid" },
      ])
        await assert.rejects(
          createOrder(user, { ...input(method), fulfillmentType }),
          (error) => error.status === 503,
        );
  assert.throws(assertCustomerOrderingEnabled, (error) => error.status === 503);
  assert.deepEqual(counts(), before);
  assert.equal(
    database.prepare("SELECT stock_quantity FROM products WHERE id=1").get()
      .stock_quantity,
    100,
  );
});

test("prelaunch denies new provider charges without reading settings; does not replace callback/status configuration", async () => {
  process.env.WARKOST_RELEASE_MODE = "prelaunch";
  let reads = 0;
  const settings = {
    get: async () => {
      reads++;
      return { value: "true" };
    },
  };
  assert.equal(await midtransNewPaymentsEnabled(settings), false);
  assert.equal(reads, 0);
  delete process.env.WARKOST_RELEASE_MODE;
  assert.equal(await midtransNewPaymentsEnabled(settings), true);
  assert.equal(reads, 1);
});

test("existing isolated UAT order path still works and production omission blocks the same payload", async () => {
  delete process.env.WARKOST_RELEASE_MODE;
  const order = await createOrder(customer, input("CASH"), {
    nowMs: Date.parse("2026-10-23T12:00:00+07:00"),
  });
  assert.ok(order.id);
  process.env.DEPLOYMENT_ENV = "production";
  const before = counts();
  await assert.rejects(
    createOrder(customer, input("CASH")),
    (error) => error.status === 503,
  );
  assert.deepEqual(counts(), before);
});

test("enabling prelaunch preserves signed settlement/replay for an existing Sandbox intent, with one effect set", async () => {
  const { midtransFixture, signedMidtrans, fixtureMerchant } =
    await import("./helpers/midtrans-fixture.mjs");
  const { runMidtransReconciliation, handleMidtransNotification } =
    await import("../lib/midtrans-reconciliation.mjs");
  const api = "fixture-api-" + crypto.randomUUID(),
    signing = "fixture-signing-" + crypto.randomUUID();
  Object.assign(process.env, {
    DEPLOYMENT_ENV: "isolated-uat",
    WARKOST_RELEASE_MODE: "",
    PAYMENT_PROVIDER_MODE: "midtrans-sandbox",
    MIDTRANS_TRANSPORT_ENABLED: "true",
    MIDTRANS_PRODUCTION_ENABLED: "false",
    MIDTRANS_SANDBOX_SERVER_KEY: api,
    MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY: signing,
    MIDTRANS_SANDBOX_MERCHANT_ID: fixtureMerchant,
  });
  database
    .prepare(
      "UPDATE settings SET value='true' WHERE key='midtrans_qris_new_enabled'",
    )
    .run();
  const order = await createOrder(customer, input("QRIS"), {
    nowMs: Date.parse("2026-10-23T12:00:00+07:00"),
  });
  const fixture = midtransFixture(api, { signatureKey: signing });
  await runMidtransReconciliation({ fetcher: fixture.fetcher });
  const original = signedMidtrans(
    fixture.setStatus(order.payment.transaction_reference, "settlement"),
    signing,
  );
  process.env.WARKOST_RELEASE_MODE = "prelaunch";
  await handleMidtransNotification(original, { fetcher: fixture.fetcher });
  await handleMidtransNotification(original, { fetcher: fixture.fetcher });
  assert.equal(
    database
      .prepare("SELECT status FROM payments WHERE id=?")
      .get(order.payment.id).status,
    "PAID",
  );
  assert.equal(
    database
      .prepare(
        "SELECT COUNT(*) n FROM stock_movements WHERE order_id=? AND kind='SALE'",
      )
      .get(order.id).n,
    1,
  );
  assert.equal(
    database
      .prepare("SELECT COUNT(*) n FROM print_jobs WHERE order_id=?")
      .get(order.id).n,
    2,
  );
  assert.equal(
    database
      .prepare(
        "SELECT COUNT(*) n FROM midtrans_qris_callback_evidence WHERE payment_id=?",
      )
      .get(order.payment.id).n,
    1,
  );
  assert.equal(fixture.requests.filter((r) => r.method === "POST").length, 1);
  await assert.rejects(
    createOrder(customer, input("QRIS")),
    (error) => error.status === 503,
  );
});

test("explicit Geoapify approval permits pre-launch search without enabling ordering or payment", () => {
  const approved = {
    DEPLOYMENT_ENV: "production",
    WARKOST_RELEASE_MODE: "prelaunch",
    CUSTOMER_ORDERING_ENABLED: "false",
    MIDTRANS_TRANSPORT_ENABLED: "false",
    MIDTRANS_PRODUCTION_ENABLED: "false",
    PAYMENT_PROVIDER_MODE: "disabled",
    DATABASE_URL: "mysql://fixture:fixture@127.0.0.1/fixture_only",
    WARKOST_GEOAPIFY_APPROVED: "true",
    GEOLOCATION_EXTERNAL_ENABLED: "true",
    GEOLOCATION_TRUST_PROXY: "true",
    GEOAPIFY_API_KEY: "fixture-only",
    SESSION_SECRET: "fixture-session-secret-not-for-production",
  };
  assert.deepEqual(prelaunchConfigurationErrors(approved), []);
  assert.equal(newCustomerOrdersEnabled(approved), false);
  for (const [key, value] of [
    ["GEOLOCATION_TRUST_PROXY", "false"],
    ["GEOAPIFY_API_KEY", " "],
    ["SESSION_SECRET", ""],
    ["CUSTOMER_ORDERING_ENABLED", "true"],
    ["MIDTRANS_TRANSPORT_ENABLED", "true"],
    ["MIDTRANS_PRODUCTION_ENABLED", "true"],
    ["PAYMENT_PROVIDER_MODE", "midtrans-production"],
  ]) {
    assert.ok(prelaunchConfigurationErrors({ ...approved, [key]: value })
      .some((message) => message.startsWith(key)));
  }
  const off = { ...approved, GEOLOCATION_EXTERNAL_ENABLED: "false" };
  assert.deepEqual(prelaunchConfigurationErrors(off), []);
  assert.equal(newCustomerOrdersEnabled(off), false);
});
