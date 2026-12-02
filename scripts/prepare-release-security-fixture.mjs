// Synthetic loopback browser fixture ONLY. Never run against an operational DB.
import path from "node:path";
import fs from "node:fs";
import sharp from "sharp";
if (
  process.env.NODE_ENV === "production" ||
  process.env.DEPLOYMENT_ENV !== "demo" ||
  process.env.DATABASE_URL ||
  process.env.RELEASE_SECURITY_FIXTURE !== "true"
)
  throw Error("Release security fixture requires local demo SQLite");
const databaseFile = path.resolve(process.env.DATABASE_PATH || "");
const allowed = path.resolve(".uat") + path.sep;
const control = path.resolve(
  process.env.WARKOST_RELEASE_SECURITY_FIXTURE_FILE || "",
);
if (!databaseFile.startsWith(allowed) || !control.startsWith(allowed))
  throw Error("Fixture paths must be inside .uat");
const { db } = await import("../lib/db.mjs");
const { storeImageAsset } = await import("../lib/media.mjs");
const { hasDeliveryProof } = await import("../lib/delivery-proofs.mjs");
const { hashPassword } = await import("../lib/auth.mjs");
const database = db();
const user = (role) =>
  database
    .prepare("SELECT id,role FROM users WHERE role=? AND email=?")
    .get(role, role.toLowerCase() + "@warkost.local");
const customer = user("CUSTOMER"),
  driver = user("DRIVER"),
  manager = user("MANAGER");
if (!customer || !driver || !manager) throw Error("Synthetic users missing");
const image = new File(
  [
    await sharp({
      create: { width: 16, height: 16, channels: 3, background: "#79452e" },
    })
      .png()
      .toBuffer(),
  ],
  "synthetic-security.png",
  { type: "image/png" },
);
const publicMedia = await storeImageAsset(manager, image),
  privateMedia = await storeImageAsset(driver, image);
const product = database
  .prepare("SELECT id FROM products WHERE active=1 ORDER BY id LIMIT 1")
  .get();
database
  .prepare("UPDATE products SET image_url=? WHERE id=?")
  .run(publicMedia.url, product.id);
const address = database
  .prepare("SELECT id FROM addresses WHERE user_id=? LIMIT 1")
  .get(customer.id);
if (!address) throw Error("Synthetic address missing");
const order = database
  .prepare(
    "INSERT INTO orders(customer_id,address_id,status,subtotal,total) VALUES(?,?,'DELIVERED',25000,25000)",
  )
  .run(customer.id, address.id).lastInsertRowid;
const delivery = database
  .prepare("INSERT INTO deliveries(order_id,driver_id) VALUES(?,?)")
  .run(order, driver.id).lastInsertRowid;
await hasDeliveryProof(Number(order));
database
  .prepare(
    "INSERT INTO delivery_proofs(order_id,delivery_id,driver_id,media_id) VALUES(?,?,?,?)",
  )
  .run(order, delivery, driver.id, privateMedia.id);
database
  .prepare(
    "INSERT INTO users(name,email,password_hash,role,active,email_verified_at) VALUES('Synthetic other Customer','security-other@fixture.test',?,'CUSTOMER',1,CURRENT_TIMESTAMP)",
  )
  .run(hashPassword(process.env.SEED_DEMO_PASSWORD));
database
  .prepare(
    "INSERT INTO users(name,email,password_hash,role,active,email_verified_at) VALUES('Synthetic other Driver','security-other-driver@fixture.test',?,'DRIVER',1,CURRENT_TIMESTAMP)",
  )
  .run(hashPassword(process.env.SEED_DEMO_PASSWORD));
fs.writeFileSync(
  control,
  JSON.stringify({
    publicMediaId: publicMedia.id,
    privateMediaId: privateMedia.id,
    synthetic: true,
  }),
  { flag: "wx" },
);
console.log("Isolated release security fixture prepared");
