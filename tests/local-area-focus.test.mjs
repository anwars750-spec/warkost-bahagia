import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { withLocalAreaPreview } from "../lib/local-area-focus.mjs";
import { haversineMeters } from "../lib/delivery.mjs";

test("420 local area suggestions have an in-range viewport hint, never a delivery point", () => {
  const db = new DatabaseSync(fileURLToPath(new URL("../lib/local-area-index.sqlite", import.meta.url)), { readOnly: true });
  try {
    const entries = db.prepare("select id,nama from saran").all();
    assert.equal(entries.length, 420);
    for (const row of entries) {
      const bare = { placeId: "area:" + row.id, source: "local-area", requiresPinConfirmation: true };
      const item = withLocalAreaPreview(bare);
      const guide = item.areaPreview;
      assert.ok(guide, row.nama);
      assert.ok(guide.context.length > 0, row.nama);
      assert.ok(!("latitude" in item) && !("longitude" in item), row.nama);
      assert.equal(item.requiresPinConfirmation, true);
      assert.ok(guide.minKm >= 0 && guide.minKm <= guide.maxKm && guide.maxKm <= 10, row.nama);
      const distance = haversineMeters({ latitude: -6.9217, longitude: 106.9272 }, guide);
      assert.ok(distance < 10_000, row.nama);
      assert.ok(distance >= (guide.minKm - .035) * 1000 && distance <= (guide.maxKm + .035) * 1000, row.nama);
    }
  } finally {
    db.close();
  }
});

test("Ajid I and II guides are clearly named, with paired context only for Ajid II", () => {
  function area(id) {
    return withLocalAreaPreview({ placeId: "area:" + id, source: "local-area", requiresPinConfirmation: true }).areaPreview;
  }
  assert.equal(area("gang:32.72.02.1003:ajid-1").context, "Gunung Parang");
  assert.equal(area("gang:32.72.02:ajid-2").context, "Gunung Parang–Kebonjati, Cikole");
  assert.equal(area("unknown"), undefined);
  const point = { latitude: -6.921, longitude: 106.926, source: "local-landmark" };
  assert.equal(withLocalAreaPreview(point), point);
  const broadProvider = { placeId: "provider-1", source: "geoapify", requiresPinConfirmation: true };
  assert.equal(withLocalAreaPreview(broadProvider), broadProvider);
});
