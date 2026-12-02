import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
const root = mkdtempSync(path.join(tmpdir(), "warkost-public-data-"));
process.env.DATABASE_URL = "";
process.env.DATABASE_PATH = path.join(root, "fixture.db");
process.env.UPLOAD_DIRECTORY = path.join(root, "uploads");
const { db } = await import("../lib/db.mjs");
const { storeImageAsset, readImage } = await import("../lib/media.mjs");
const { listCatalog } = await import("../lib/catalog.mjs");
const { getSettings } = await import("../lib/settings.mjs");
const { listActiveBanners } = await import("../lib/banners.mjs");
const { hasDeliveryProof } = await import("../lib/delivery-proofs.mjs");
const database = db();
database.exec(`
INSERT INTO users(id,name,email,password_hash,role) VALUES
 (1,'Manager','manager@fixture.test','x','MANAGER'),(2,'Owner','owner@fixture.test','x','OWNER'),
 (3,'Admin','admin@fixture.test','x','ADMIN'),(4,'Driver','driver@fixture.test','x','DRIVER'),
 (5,'Customer','customer@fixture.test','x','CUSTOMER'),(6,'Other','other@fixture.test','x','CUSTOMER'),
 (7,'Other driver','other-driver@fixture.test','x','DRIVER'),(8,'Other manager','other-manager@fixture.test','x','MANAGER');
INSERT INTO categories(id,name) VALUES(1,'Fixture');
INSERT INTO products(id,category_id,name,price,stock_quantity) VALUES(1,1,'Fixture',25000,100);
INSERT INTO addresses(id,user_id,label,detail,latitude,longitude) VALUES(1,5,'Fixture','Fixture',-6.9,106.9);
INSERT INTO orders(id,customer_id,address_id,status,subtotal,total) VALUES(1,5,1,'ON_DELIVERY',25000,25000);
INSERT INTO deliveries(id,order_id,driver_id) VALUES(1,1,4);
`);
const manager = { id: 1, role: "MANAGER" },
  owner = { id: 2, role: "OWNER" },
  admin = { id: 3, role: "ADMIN" },
  driver = { id: 4, role: "DRIVER" },
  customer = { id: 5, role: "CUSTOMER" };
const file = new File(
  [
    await sharp({
      create: { width: 8, height: 8, channels: 3, background: "#79452e" },
    })
      .png()
      .toBuffer(),
  ],
  "fixture.png",
  { type: "image/png" },
);
let product, proof;
const as = (user) => ({ resolveUser: async () => user });

test("unpublished upload is a private preview; published product remains public without session lookup or DDL", async () => {
  product = await storeImageAsset(manager, file);
  await assert.rejects(readImage(product.id), (e) => e.status === 404);
  assert.equal((await readImage(product.id, as(manager))).public, false);
  await assert.rejects(
    readImage(product.id, as({ id: 8, role: "MANAGER" })),
    (e) => e.status === 404,
  );
  database
    .prepare("UPDATE products SET image_url=? WHERE id=1")
    .run(product.url);
  const result = await readImage(product.id, {
    resolveUser: async () => {
      throw Error("Public photo must not query a session");
    },
  });
  assert.equal(result.public, true);
  assert.equal(result.mimeType, "image/webp");
  assert.equal(
    database
      .prepare("SELECT name FROM sqlite_master WHERE name='delivery_proofs'")
      .get(),
    undefined,
  );
  database.prepare("UPDATE categories SET active=0 WHERE id=1").run();
  await assert.rejects(readImage(product.id), (e) => e.status === 404);
  database.prepare("UPDATE categories SET active=1 WHERE id=1").run();
});

test("proof media denies anonymous/unrelated roles; owner, admin, assigned driver and owning Customer can read privately", async () => {
  proof = await storeImageAsset(driver, file);
  // Even an accidental product reference cannot publish a Driver upload before
  // the proof relation commits, nor after it exists.
  database.prepare("UPDATE products SET image_url=? WHERE id=1").run(proof.url);
  await assert.rejects(readImage(proof.id), (e) => e.status === 404);
  await hasDeliveryProof(1);
  database
    .prepare(
      "INSERT INTO delivery_proofs(order_id,delivery_id,driver_id,media_id) VALUES(1,1,4,?)",
    )
    .run(proof.id);
  for (const actor of [
    null,
    { id: 6, role: "CUSTOMER" },
    { id: 7, role: "DRIVER" },
    manager,
    { ...driver, active: 0 },
  ])
    await assert.rejects(
      readImage(proof.id, as(actor)),
      (e) => e.status === 404,
    );
  for (const actor of [owner, admin, driver, customer]) {
    const result = await readImage(proof.id, as(actor));
    assert.equal(result.public, false);
    assert.ok(result.bytes.length > 0);
  }
  database
    .prepare("UPDATE products SET image_url=? WHERE id=1")
    .run(product.url);
});

test("public contact exposes only the configured business phone, with approved fallback; Customer settings permission stays denied", async () => {
  database.prepare("DELETE FROM settings WHERE key='business_whatsapp'").run();
  assert.equal((await listCatalog()).businessWhatsApp, "6281310358558");
  database
    .prepare(
      "INSERT INTO settings(key,value) VALUES('business_whatsapp','0813-1035-8558'),('smtp_password','fixture-private-setting'),('printer_admin_host','192.0.2.1')",
    )
    .run();
  const catalog = await listCatalog();
  assert.equal(catalog.businessWhatsApp, "6281310358558");
  assert.ok(!JSON.stringify(catalog).includes("fixture-private-setting"));
  assert.ok(!JSON.stringify(catalog).includes("192.0.2.1"));
  await assert.rejects(getSettings(customer), (e) => e.status === 403);
});

test("Production banner reads never seed demo rows/settings and omit existing demo while keeping genuine banners", async () => {
  const prior = process.env.DEPLOYMENT_ENV;
  process.env.DEPLOYMENT_ENV = "production";
  try {
    database.exec(
      "DELETE FROM banners; DELETE FROM settings WHERE key='standalone_banner_initialized_v1'",
    );
    assert.deepEqual(await listActiveBanners(), []);
    assert.equal(
      database
        .prepare(
          "SELECT key FROM settings WHERE key='standalone_banner_initialized_v1'",
        )
        .get(),
      undefined,
    );
    database
      .prepare(
        "INSERT INTO banners(internal_name,image_url) VALUES('Demo','/demo/promo-warkost.webp'),('Approved fixture',?)",
      )
      .run(product.url);
    const before = database.prepare("SELECT total_changes() n").get().n;
    const rows = await listActiveBanners();
    assert.deepEqual(
      rows.map((r) => r.image_url),
      [product.url],
    );
    assert.equal(database.prepare("SELECT total_changes() n").get().n, before);
    assert.equal(database.prepare("SELECT COUNT(*) n FROM banners").get().n, 2);
  } finally {
    if (prior === undefined) delete process.env.DEPLOYMENT_ENV;
    else process.env.DEPLOYMENT_ENV = prior;
  }
});
