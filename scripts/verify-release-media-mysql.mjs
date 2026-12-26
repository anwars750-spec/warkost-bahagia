// Fresh synthetic CI database ONLY; not an actual CP037 clone/restore gate.
import mysql from "mysql2/promise";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import sharp from "sharp";
const url = new URL(process.env.RELEASE_FIXTURE_MYSQL_URL || "invalid:");
if (
  process.env.GITHUB_ACTIONS !== "true" ||
  url.protocol !== "mysql:" ||
  url.hostname !== "127.0.0.1" ||
  url.pathname !== "/warkost_release_ci"
)
  throw Error("Dedicated disposable CI MySQL required");
const raw = url.href;
const connection = await mysql.createConnection(raw);
try {
  const [[row]] = await connection.query(
    "SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema=DATABASE()",
  );
  assert.equal(Number(row.n), 0, "Require EMPTY disposable database");
} finally {
  await connection.end();
}
Object.assign(process.env, {
  DATABASE_URL: raw,
  DATABASE_PATH: "",
  NODE_ENV: "test",
  DEPLOYMENT_ENV: "production",
  WARKOST_RELEASE_MODE: "prelaunch",
  CUSTOMER_ORDERING_ENABLED: "false",
  MIDTRANS_TRANSPORT_ENABLED: "false",
  MIDTRANS_PRODUCTION_ENABLED: "false",
  GEOLOCATION_EXTERNAL_ENABLED: "false",
  GEOLOCATION_TRUST_PROXY: "false",
  UPLOAD_DIRECTORY: mkdtempSync(path.join(os.tmpdir(), "release-media-ci-")),
});
const migrated = spawnSync(process.execPath, ["scripts/migrate-mysql.mjs"], {
  env: process.env,
  encoding: "utf8",
});
if (migrated.status !== 0) throw Error("Disposable fixture migration failed");
assert.match(migrated.stdout, /Migrasi diterapkan: 039_pickup_ojol.sql/);
assert.match(migrated.stdout, /Migrasi diterapkan: 040_pickup_ojol_proof.sql/);
const repeated = spawnSync(process.execPath, ["scripts/migrate-mysql.mjs"], {
  env: process.env,
  encoding: "utf8",
});
assert.equal(repeated.status, 0, "Repeated migration must be safe");
assert.match(repeated.stdout, /Sudah diterapkan: 039_pickup_ojol.sql/);
assert.match(repeated.stdout, /Sudah diterapkan: 040_pickup_ojol_proof.sql/);
const store = await import("../lib/store.mjs");
const { storeImageAsset, readImage } = await import("../lib/media.mjs");
const { completePickupOrder } = await import("../lib/domain.mjs");
try {
  await store.run(
    "INSERT INTO users(id,name,email,password_hash,role) VALUES(1,'Fixture Manager','m@example.test','fixture','MANAGER'),(2,'Fixture Customer','c@example.test','fixture','CUSTOMER'),(3,'Fixture Driver','d@example.test','fixture','DRIVER'),(4,'Fixture Admin','a@example.test','fixture','ADMIN')",
  );
  // Existing migrations legitimately create categories1–3; keep this isolated
  // fixture separate instead of deleting or reusing business defaults.
  await store.run("INSERT INTO categories(id,name) VALUES(9001,'Fixture')");
  await store.run(
    "INSERT INTO products(id,category_id,name,price,stock_quantity) VALUES(9001,9001,'Fixture',25000,10)",
  );
  await store.run(
    "INSERT INTO addresses(id,user_id,label,detail,latitude,longitude) VALUES(1,2,'Fixture','Fixture',-6.9,106.9)",
  );
  await store.run(
    "INSERT INTO orders(id,customer_id,address_id,total) VALUES(1,2,1,25000)",
  );
  await store.run(
    "INSERT INTO deliveries(id,order_id,driver_id) VALUES(1,1,3)",
  );
  await store.run(
    "INSERT INTO orders(id,customer_id,address_id,total,fulfillment_type,pickup_method,delivery_fee) VALUES(2,2,1,25000,'PICKUP','OJOL',0)",
  );
  const legacy = await store.get("SELECT pickup_method FROM orders WHERE id=1");
  const ojol = await store.get("SELECT fulfillment_type,pickup_method,delivery_fee FROM orders WHERE id=2");
  assert.equal(legacy.pickup_method, null);
  assert.equal(ojol.fulfillment_type, "PICKUP");
  assert.equal(ojol.pickup_method, "OJOL");
  assert.equal(Number(ojol.delivery_fee), 0);
  console.log("MYSQL 039 PASS: migration, rerun, legacy NULL, pickup OJOL enum and zero fee");
  const file = new File(
    [
      await sharp({
        create: { width: 8, height: 8, channels: 3, background: "#79452e" },
      })
        .png()
        .toBuffer(),
    ],
    "synthetic.png",
    { type: "image/png" },
  );
  await store.run("UPDATE orders SET status='READY' WHERE id=2");
  await store.run("INSERT INTO payments(order_id,method,status,amount) VALUES(2,'QRIS','PAID',25000)");
  const admin = {id:4,role:"ADMIN"};
  await assert.rejects(completePickupOrder(admin,2), /Foto bukti serah terima/);
  assert.equal((await completePickupOrder(admin,2,file)).status,"DELIVERED");
  assert.equal((await completePickupOrder(admin,2,file)).replayed,true);
  const pickupProof=await store.get("SELECT * FROM pickup_proofs WHERE order_id=2");
  assert.equal(Number(pickupProof.admin_id),4);
  assert.equal((await readImage(pickupProof.media_id,{resolveUser:async()=>({id:2,role:"CUSTOMER"})})).public,false);
  await assert.rejects(readImage(pickupProof.media_id),e=>e.status===404);
  await assert.rejects(readImage(pickupProof.media_id,{resolveUser:async()=>({id:3,role:"DRIVER"})}),e=>e.status===404);
  await store.run("UPDATE products SET image_url=? WHERE id=9001","/api/media/"+pickupProof.media_id);
  await assert.rejects(readImage(pickupProof.media_id),e=>e.status===404);
  console.log("MYSQL 040 PASS: mandatory photo, atomic completion, replay, private proof");
  const product = await storeImageAsset({ id: 1, role: "MANAGER" }, file),
    proof = await storeImageAsset({ id: 3, role: "DRIVER" }, file);
  await store.run("UPDATE products SET image_url=? WHERE id=9001", product.url);
  assert.equal((await readImage(product.id)).public, true);
  await store.run(
    "INSERT INTO delivery_proofs(order_id,delivery_id,driver_id,media_id) VALUES(1,1,3,?)",
    proof.id,
  );
  await assert.rejects(readImage(proof.id), (e) => e.status === 404);
  assert.equal(
    (
      await readImage(proof.id, {
        resolveUser: async () => ({ id: 2, role: "CUSTOMER" }),
      })
    ).public,
    false,
  );
  await assert.rejects(
    readImage(proof.id, {
      resolveUser: async () => ({ id: 1, role: "MANAGER" }),
    }),
    (e) => e.status === 404,
  );
  await store.run("UPDATE products SET image_url=? WHERE id=9001", proof.url);
  await assert.rejects(readImage(proof.id), (e) => e.status === 404);
  console.log(
    JSON.stringify({
      status: "PASS",
      evidenceClass: "FRESH_SYNTHETIC_MYSQL_NOT_ACTUAL_CP037",
      checks: [
        "public product photo",
        "private proof ownership",
        "unrelated role denied",
        "proof publication denied",
        "pickup method migration and persistence",
        "pickup Ojol proof migration and privacy",
      ],
      realProviderCalls: 0,
    }),
  );
} finally {
  await store.close();
}
