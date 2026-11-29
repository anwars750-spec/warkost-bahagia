// EMPTY disposable CI schema only. Never accepts the staging DATABASE_URL.
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import { spawnSync } from "node:child_process";
import mysql from "mysql2/promise";
import { loadMysqlMigrations } from "../lib/mysql-operations.mjs";
import {
  fixtureMerchant,
  midtransFixture,
  signedMidtrans,
} from "../tests/helpers/midtrans-fixture.mjs";
const url = process.env.MIDTRANS_FIXTURE_MYSQL_URL;
const u = new URL(url || "https://invalid");
assert.equal(process.env.CI, "true");
assert.equal(u.protocol, "mysql:");
assert.equal(u.hostname, "127.0.0.1");
assert.equal(u.pathname, "/warkost_midtrans_ci");
assert.ok(!process.env.DATABASE_URL, "Do not inherit an operational DSN");
const keyColumn = String.fromCharCode(96) + "key" + String.fromCharCode(96);
const apiKey = "fixture-api-" + crypto.randomUUID();
const signatureKey = "fixture-signature-" + crypto.randomUUID();
Object.assign(process.env, {
  DATABASE_URL: url,
  DEPLOYMENT_ENV: "isolated-uat",
  PAYMENT_PROVIDER_MODE: "midtrans-sandbox",
  MIDTRANS_TRANSPORT_ENABLED: "true",
  MIDTRANS_PRODUCTION_ENABLED: "false",
  MIDTRANS_SANDBOX_SERVER_KEY: apiKey,
  MIDTRANS_SANDBOX_SIGNATURE_SECRET_KEY: signatureKey,
  MIDTRANS_SANDBOX_MERCHANT_ID: fixtureMerchant,
});
const db = await mysql.createConnection({
  uri: url,
  multipleStatements: false,
  dateStrings: true,
});
const store = await import("../lib/store.mjs");
try {
  const [existing] = await db.query("SHOW TABLES");
  assert.equal(existing.length, 0, "Require disposable EMPTY schema");
  await db.query("SET time_zone='+00:00'");
  await db.query(
    "CREATE TABLE schema_migrations(version VARCHAR(120) PRIMARY KEY, checksum CHAR(64) NOT NULL) ENGINE=InnoDB",
  );
  // 037 is explicitly NOT executed. It is unrelated to payment fixtures.
  const migrations = loadMysqlMigrations().filter(
    (m) => !m.version.startsWith("037_"),
  );
  for (const migration of migrations) {
    for (const sql of migration.content
      .replace(/^--.*$/gm, "")
      .split(";")
      .map((s) => s.trim())
      .filter(Boolean))
      await db.query(sql);
    await db.execute(
      "INSERT INTO schema_migrations(version,checksum) VALUES(?,?)",
      [migration.version, migration.checksum],
    );
  }
  const migration = migrations.find((m) => m.version.startsWith("038_"));
  const [ledger] = await db.execute(
    "SELECT checksum FROM schema_migrations WHERE version=?",
    [migration.version],
  );
  assert.equal(ledger[0].checksum, migration.checksum); // Same rerun path: ledger prevents duplicate DDL.
  const [geo] = await db.query("SHOW TABLES LIKE 'geo_credit_%'");
  assert.equal(geo.length, 0);
  const seed = spawnSync(process.execPath, ["scripts/seed.mjs"], {
    encoding: "utf8",
    env: {
      ...process.env,
      NODE_ENV: "test",
      SEED_DEMO_PASSWORD: "IsolatedFixtureOnly#2026",
    },
  });
  assert.equal(seed.status, 0, "Isolated seed must succeed");
  await db.execute(
    "INSERT IGNORE INTO settings(" +
      keyColumn +
      ",value) VALUES('midtrans_qris_new_enabled','false')",
  );
  await db.execute(
    "UPDATE settings SET value='true' WHERE " +
      keyColumn +
      "='printer_simulation'",
  );
  const { createOrder, sweepPaidQrisAutoConfirm } =
    await import("../lib/domain.mjs");
  const { ensurePickupAddress } = await import("../lib/pickup.mjs");
  const {
    runMidtransReconciliation,
    handleMidtransNotification,
    updateMidtransOperations,
  } = await import("../lib/midtrans-reconciliation.mjs");
  const customer = await store.get(
    "SELECT id,role FROM users WHERE role='CUSTOMER' ORDER BY id LIMIT 1",
  );
  const owner = await store.get(
    "SELECT id,role FROM users WHERE role='OWNER' LIMIT 1",
  );
  const product = await store.get(
    "SELECT id FROM products WHERE active=1 AND prep_station='KITCHEN' ORDER BY id LIMIT 1",
  );
  const address = await ensurePickupAddress(customer.id);
  const payload = {
    addressId: address.id,
    fulfillmentType: "PICKUP",
    method: "QRIS",
    idempotencyKey: crypto.randomUUID(),
    items: [{ productId: product.id, quantity: 1 }],
  };
  const options = { nowMs: Date.parse("2026-10-23T12:00:00+07:00") };
  await assert.rejects(createOrder(customer, payload, options), {
    status: 503,
  });
  await updateMidtransOperations(owner, {
    action: "set-new-payments",
    enabled: true,
  });
  const created = await Promise.all([
    createOrder(customer, payload, options),
    createOrder(customer, payload, options),
  ]);
  assert.equal(created[0].id, created[1].id);
  const order = created[0];
  const fixture = midtransFixture(apiKey, { signatureKey });
  await Promise.all([
    runMidtransReconciliation({ fetcher: fixture.fetcher }),
    runMidtransReconciliation({ fetcher: fixture.fetcher }),
  ]);
  assert.equal(fixture.requests.filter((r) => r.method === "POST").length, 1);
  const data = fixture.setStatus(
    order.payment.transaction_reference,
    "settlement",
  );
  await assert.rejects(
    handleMidtransNotification(signedMidtrans(data, apiKey), {
      fetcher: fixture.fetcher,
    }),
    { status: 401 },
  );
  await updateMidtransOperations(owner, {
    action: "set-new-payments",
    enabled: false,
  });
  const signed = signedMidtrans(data, signatureKey);
  await Promise.all(
    Array.from({ length: 4 }, () =>
      handleMidtransNotification(signed, { fetcher: fixture.fetcher }),
    ),
  );
  assert.equal(
    (await store.get("SELECT status FROM payments WHERE order_id=?", order.id))
      .status,
    "PAID",
  );
  assert.equal(
    (
      await store.get(
        "SELECT COUNT(*) n FROM stock_movements WHERE order_id=? AND kind='SALE'",
        order.id,
      )
    ).n,
    1,
  );
  const jobs = await store.all(
    "SELECT station,COUNT(*) n FROM print_jobs WHERE order_id=? GROUP BY station ORDER BY station",
    order.id,
  );
  assert.deepEqual(
    jobs.map((j) => [j.station, Number(j.n)]),
    [
      ["ADMIN", 1],
      ["KITCHEN", 1],
    ],
  );
  // Age only this synthetic payment to satisfy the existing real auto-confirm delay.
  await store.run("UPDATE payments SET paid_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 2 MINUTE) WHERE order_id=?",order.id);
  await sweepPaidQrisAutoConfirm();
  await sweepPaidQrisAutoConfirm();
  assert.equal(
    (
      await store.get(
        "SELECT COUNT(*) n FROM audit_logs WHERE action='ORDER_AUTO_CONFIRMED' AND JSON_EXTRACT(details,'$.orderId')=?",
        order.id,
      )
    ).n,
    1,
  );
  assert.equal(
    (
      await store.get(
        "SELECT COUNT(*) n FROM midtrans_qris_callback_evidence WHERE payment_id=?",
        order.payment.id,
      )
    ).n,
    1,
  );
  console.log(
    JSON.stringify({
      status: "PASS",
      database: "disposable MySQL8",
      migration038: "APPLIED_AND_CHECKSUM_MATCH",
      migration037Executed: false,
      checks: [
        "concurrent checkout intent",
        "single charge",
        "401 wrong key",
        "authenticated callback logic",
        "parallel replay",
        "one stock movement",
        "Admin/Kitchen unique jobs",
        "one fulfillment",
        "creation OFF preserves reconciliation",
      ],
    }),
  );
} finally {
  await store.close();
  await db.end();
}
