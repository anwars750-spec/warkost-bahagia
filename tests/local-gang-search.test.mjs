import assert from "node:assert/strict";
import test from "node:test";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { createCombinedSearch } from "../lib/local-area-search.mjs";
import { localLandmarkSuggestions } from "../lib/local-landmarks.mjs";

const path = fileURLToPath(new URL("../lib/local-area-index.sqlite", import.meta.url));
const origin = { latitude: -6.9217, longitude: 106.9272 };
test("gang index recognizes numbered aliases and requires a confirmed point", () => {
  const db = new DatabaseSync(path, { readOnly: true });
  const alleys = db.prepare("SELECT id,nama,desa FROM saran WHERE jenis='gang'").all();
  assert.equal(alleys.length, 38);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM saran").get().n, 354);
  const index = createCombinedSearch({ path, origin, searchLandmarks: localLandmarkSuggestions });
  try {
    for (const alley of alleys) {
      const matches = index.lookup(alley.nama + " " + alley.desa);
      assert.ok(matches.length <= 3);
      const picks = matches.filter((row) => row.placeId === "area:" + alley.id);
      assert.equal(picks.length, 1, alley.nama);
      assert.equal(picks[0].requiresPinConfirmation, true);
      assert.ok(!("latitude" in picks[0]) && !("longitude" in picks[0]));
    }
    for (const q of ["Ajid", "Gg Ajid", "Gang Ajid"])
      assert.deepEqual(new Set(index.lookup(q).filter((r) => r.kind === "gang").map((r) => r.name)),
        new Set(["Gang Ajid I", "Gang Ajid II"]));
    assert.equal(index.lookup("Gg Ajid 1")[0].name, "Gang Ajid I");
    assert.equal(index.lookup("Gg Ajid 2")[0].name, "Gang Ajid II");
    assert.deepEqual(index.lookup("Gang Ajid 11"), []);
    assert.deepEqual(index.lookup("Gang Ajid I Kebonjati"), []);
    assert.equal(index.lookup("Kp Cidadap").length, 2);
  } finally {
    index.close();
    db.close();
  }
});

test("Gang Ajid II supports both observed area qualifiers without guessing delivery coordinates", () => {
  const x = createCombinedSearch({ path, origin, searchLandmarks: localLandmarkSuggestions });
  try {
    for (const q of [
      "Gg Ajid 2", "Gang Ajid II", "Gang Ajid II Gunungparang",
      "Gang Ajid II Gunung Parang", "Gang Ajid II Kebonjati", "Gang Ajid II Kebon Jati",
      "Gang Ajid II Cikole", "Gg Ajid 2 Gunungparang", "Gg Ajid 2 Kebonjati",
    ]) {
      const r = x.lookup(q);
      assert.equal(r.length, 1, q);
      assert.deepEqual(r[0], {
        placeId: "area:gang:32.72.02:ajid-2", name: "Gang Ajid II", kind: "gang",
        source: "local-area", address: "Cikole, Kota Sukabumi", requiresPinConfirmation: true,
      }, q);
    }
    for (const q of ["Gang Ajid 11", "Gang Ajid I Kebonjati", "Gang Ajid II Baros"])
      assert.deepEqual(x.lookup(q), [], q);
    assert.equal(x.lookup("Gg Ajid 1")[0].name, "Gang Ajid I");
    assert.equal(x.lookup("Gang Ajid").filter(r => r.name === "Gang Ajid II").length, 1);
    assert.ok(x.lookup("Ajid").length <= 3);
  } finally { x.close(); }
});
