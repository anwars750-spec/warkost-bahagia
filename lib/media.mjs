import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import * as store from "./store.mjs";
import { DomainError, requiredCapability } from "./domain.mjs";
import { CAPABILITIES } from "./rbac.mjs";
const allowed = new Set(["jpeg", "png", "webp", "avif"]);
const root = () => {
  if (process.env.NODE_ENV === "production" && !process.env.UPLOAD_DIRECTORY)
    throw Error("UPLOAD_DIRECTORY wajib disetel pada produksi");
  return path.resolve(
    /*turbopackIgnore: true*/ process.env.UPLOAD_DIRECTORY || "./data/uploads",
  );
};
export async function storeImageAsset(user, file, writer = store) {
  if (!user?.id) throw new DomainError("Silakan masuk terlebih dahulu", 401);
  if (
    !file ||
    typeof file.arrayBuffer !== "function" ||
    file.size < 1 ||
    file.size > 8 * 1024 * 1024
  )
    throw new DomainError("Gambar harus berukuran 1 byte sampai 8 MB");
  const buffer = Buffer.from(await file.arrayBuffer());
  let metadata, converted;
  try {
    const image = sharp(buffer, {
      failOn: "error",
      limitInputPixels: 25_000_000,
    });
    metadata = await image.metadata();
    if (
      !allowed.has(metadata.format) ||
      !metadata.width ||
      !metadata.height ||
      metadata.width * metadata.height > 25_000_000
    )
      throw new DomainError("Format atau dimensi gambar tidak didukung");
    converted = await image
      .rotate()
      .resize({
        width: 1280,
        height: 1280,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 80, effort: 4 })
      .toBuffer();
  } catch (e) {
    if (e instanceof DomainError) throw e;
    throw new DomainError("Gambar tidak valid");
  }
  if (converted.length > 4 * 1024 * 1024)
    throw new DomainError("Gambar hasil optimasi terlalu besar");
  const id = crypto.randomUUID(),
    filename = id + ".webp",
    directory = root();
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const target = path.join(directory, filename);
  await fs.writeFile(target, converted, { flag: "wx", mode: 0o600 });
  try {
    await writer.run(
      "INSERT INTO media_assets(id,filename,mime_type,bytes_size,uploaded_by) VALUES(?,?,?,?,?)",
      id,
      filename,
      "image/webp",
      converted.length,
      user.id,
    );
  } catch (e) {
    await fs.unlink(target);
    throw e;
  }
  return {
    id,
    url: "/api/media/" + id,
    bytes: converted.length,
    width: metadata.width,
    height: metadata.height,
  };
}
// Discard only a newly written asset whose transaction definitely did not commit.
export async function discardUncommittedImage(id) {
  if (!/^[0-9a-f-]{36}$/.test(id)) return;
  if (await store.get("SELECT id FROM media_assets WHERE id=?", id)) return;
  await fs.unlink(path.join(root(), id + ".webp")).catch((error) => {
    if (error.code !== "ENOENT") throw error;
  });
}
export async function uploadImage(user, file) {
  requiredCapability(user, CAPABILITIES.CATALOG_WRITE);
  return storeImageAsset(user, file);
}
export async function readImage(id, { resolveUser = async () => null } = {}) {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
  )
    throw new DomainError("Gambar tidak ditemukan", 404);
  const asset = await store.get(
    "SELECT m.filename,m.mime_type,m.uploaded_by,u.role uploader_role FROM media_assets m JOIN users u ON u.id=m.uploaded_by WHERE m.id=?",
    id,
  );
  if (!asset) throw new DomainError("Gambar tidak ditemukan", 404);
  // Only explicitly published catalog/banner references are public. A private
  // proof takes precedence even if its URL is accidentally reused in a product.
  // SQLite proof storage is lazy; do not create a table from this GET path.
  const proofTable =
    store.isMySQL() ||
    Boolean(
      await store.get(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='delivery_proofs'",
      ),
    );
  const deliveryProof = proofTable
    ? await store.get(
        "SELECT dp.driver_id,o.customer_id FROM delivery_proofs dp JOIN orders o ON o.id=dp.order_id WHERE dp.media_id=?",
        id,
      )
    : null;
  const pickupProof = await store.get(
    "SELECT o.customer_id FROM pickup_proofs pp JOIN orders o ON o.id=pp.order_id WHERE pp.media_id=?",
    id,
  );
  const proof = deliveryProof || pickupProof;
  const url = "/api/media/" + id;
  const published =
    !proof &&
    asset.uploader_role !== "DRIVER" &&
    Boolean(
      await store.get(
        "SELECT p.id FROM products p JOIN categories c ON c.id=p.category_id LEFT JOIN product_subcategories s ON s.id=p.subcategory_id WHERE p.image_url=? AND p.active=1 AND c.active=1 AND (p.subcategory_id IS NULL OR s.active=1) UNION ALL SELECT id FROM banners WHERE image_url=? AND active=1 LIMIT 1",
        url,
        url,
      ),
    );
  if (!published) {
    const user = await resolveUser();
    const allowed =
      user &&
      user.active !== 0 &&
      (["OWNER", "ADMIN"].includes(user.role) ||
        Number(user.id) === Number(asset.uploaded_by) ||
        (user.role === "CUSTOMER" &&
          Number(user.id) === Number(proof?.customer_id)) ||
        (user.role === "DRIVER" &&
          Number(user.id) === Number(proof?.driver_id)));
    if (!allowed) throw new DomainError("Gambar tidak ditemukan", 404);
  }
  try {
    return {
      bytes: await fs.readFile(path.join(root(), id + ".webp")),
      mimeType: asset.mime_type,
      public: published,
    };
  } catch (e) {
    if (e.code === "ENOENT")
      throw new DomainError("Gambar tidak tersedia", 404);
    throw e;
  }
}
