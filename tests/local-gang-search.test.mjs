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
  assert.equal(alleys.length, 62);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM saran").get().n, 420);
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

const nextBatch = [
  ["kp:32.72.07.1004:cibitung", "Kampung Cibitung", "Kp Cibitung", "Limusnunggal", "Cibeureum"],
  ["kp:32.72.07.1004:rawa-belut", "Kampung Rawa Belut", "Kp Rawa Belut", "Limusnunggal", "Cibeureum"],
  ["kp:32.72.03.1001:sawah-lega", "Kampung Sawah Lega", "Kp Sawah Lega", "Citamiang", "Citamiang"],
  ["kp:32.72.03.1003:cijangkar", "Kampung Cijangkar", "Kp Cijangkar", "Nanggeleng", "Citamiang"],
  ["kp:32.72.03.1003:babakan-bandung", "Kampung Babakan Bandung", "Kp Babakan Bandung", "Nanggeleng", "Citamiang"],
  ["kp:32.02.31.2003:caringin-pojok", "Kampung Caringin Pojok", "Kp Caringin Pojok", "Caringin Kulon", "Caringin"],
  ["kp:32.02.31.2001:cikembang", "Kampung Cikembang", "Kp Cikembang", "Caringin Wetan", "Caringin"],
  ["kp:32.02.31.2001:kongsi", "Kampung Kongsi", "Kp Kongsi", "Caringin Wetan", "Caringin"],
  ["kp:32.02.31.2006:pangkalan", "Kampung Pangkalan", "Kp Pangkalan", "Mekarjaya", "Caringin"],
  ["kp:32.02.31.2007:cipuntang", "Kampung Cipuntang", "Kp Cipuntang", "Talaga", "Caringin"],
  ["kp:32.02.28.2003:cisande", "Kampung Cisande", "Kp Cisande", "Cijalingan", "Cicantayan"],
  ["kp:32.02.28.2003:cisande-hilir", "Kampung Cisande Hilir", "Kp Cisande Hilir", "Cijalingan", "Cicantayan"],
  ["kp:32.02.28.2004:cikukulu", "Kampung Cikukulu", "Kp Cikukulu", "Cisande", "Cicantayan"],
  ["kp:32.02.29.2002:pencelut", "Kampung Pencelut", "Kp Pencelut", "Sukasari", "Cisaat"],
  ["kp:32.02.34.2003:tanjungsari", "Kampung Tanjungsari", "Kp Tanjungsari", "Bojongsawah", "Kebonpedes"],
  ["kp:32.02.35.2002:cibayondah", "Kampung Cibayondah", "Kp Cibayondah", "Cipurut", "Cireunghas"],
  ["gang:32.72.02.1004:h-maksudi", "Gang H. Maksudi", "Gg H. Maksudi", "Kebonjati", "Cikole"],
  ["gang:32.72.02.1004:h-muchtar", "Gang H. Muchtar", "Gg H. Muchtar", "Kebonjati", "Cikole"],
  ["gang:32.72.03.1002:arayana", "Gang Arayana", "Gg Arayana", "Tipar", "Citamiang"],
  ["gang:32.72.03.1005:langgeng-jaya-1", "Gang Langgeng Jaya I", "Gg Langgeng Jaya I", "Cikondang", "Citamiang"],
  ["gang:32.72.03.1005:langgeng-jaya-2", "Gang Langgeng Jaya II", "Gg Langgeng Jaya II", "Cikondang", "Citamiang"],
  ["gang:32.72.03.1005:langgeng-jaya-3", "Gang Langgeng Jaya III", "Gg Langgeng Jaya III", "Cikondang", "Citamiang"],
  ["gang:32.72.03.1001:pancuran-9", "Gang Pancuran 9", "Gg Pancuran 9", "Citamiang", "Citamiang"],
  ["gang:32.72.03.1001:sumberjaya", "Gang Sumberjaya", "Gg Sumberjaya", "Citamiang", "Citamiang"],
  ["gang:32.72.01.1001:sriwijaya", "Gang Sriwijaya", "Gg Sriwijaya", "Gunung Puyuh", "Gunung Puyuh"],
  ["gang:32.72.01.1001:merak", "Gang Merak", "Gg Merak", "Gunung Puyuh", "Gunung Puyuh"],
  ["gang:32.72.01.1001:gelatik", "Gang Gelatik", "Gg Gelatik", "Gunung Puyuh", "Gunung Puyuh"],
  ["gang:32.72.01.1001:pembangunan", "Gang Pembangunan", "Gg Pembangunan", "Gunung Puyuh", "Gunung Puyuh"],
  ["gang:32.72.01.1001:pesantren", "Gang Pesantren", "Gg Pesantren", "Gunung Puyuh", "Gunung Puyuh"],
  ["gang:32.72.01.1001:taqwa", "Gang Taqwa", "Gg Taqwa", "Gunung Puyuh", "Gunung Puyuh"],
  ["gang:32.72.01.1001:karya", "Gang Karya", "Gg Karya", "Gunung Puyuh", "Gunung Puyuh"],
  ["gang:32.72.01.1001:rukun", "Gang Rukun", "Gg Rukun", "Gunung Puyuh", "Gunung Puyuh"],
  ["gang:32.72.01.1001:dewa", "Gang Dewa", "Gg Dewa", "Gunung Puyuh", "Gunung Puyuh"],
  ["gang:32.72.04.1001:mesjid", "Gang Mesjid", "Gg Mesjid", "Warudoyong", "Warudoyong"],
  ["gang:32.72.04.1001:dayeuh-luhur-kulon", "Gang Dayeuh Luhur Kulon", "Gg Dayeuh Luhur Kulon", "Warudoyong", "Warudoyong"],
  ["gang:32.72.04.1002:kartapura", "Gang Kartapura", "Gg Kartapura", "Nyomplong", "Warudoyong"],
  ["gang:32.72.05.1002:amris", "Gang Amris", "Gg Amris", "Jayaraksa", "Baros"],
  ["gang:32.72.03.1005:babakan", "Gang Babakan", "Gg Babakan", "Cikondang", "Citamiang"],
  ["gang:32.72.03.1002:sadewa", "Gang Sadewa", "Gg Sadewa", "Tipar", "Citamiang"],
  ["gang:32.72.04.1001:murni", "Gang Murni", "Gg Murni", "Warudoyong", "Warudoyong"],
  ["kp:32.72.02.1005:babakan-mageung", "Kampung Babakan Mageung", "Kp Babakan Mageung", "Cisarua", "Cikole"],
  ["kp:32.72.02.1006:babakan-bandung", "Kampung Babakan Bandung", "Kp Babakan Bandung", "Subangjaya", "Cikole"],
  ["kp:32.72.03.1005:dayeuhluhur-wetan", "Kampung Dayeuhluhur Wetan", "Kp Dayeuhluhur Wetan", "Cikondang", "Citamiang"],
  ["kp:32.72.01.1004:tanjung-sari", "Kampung Tanjung Sari", "Kp Tanjung Sari", "Karang Tengah", "Gunung Puyuh"],
  ["kp:32.72.01.1004:babakan-garung", "Kampung Babakan Garung", "Kp Babakan Garung", "Karang Tengah", "Gunung Puyuh"],
  ["kp:32.72.01.1004:leles", "Kampung Leles", "Kp Leles", "Karang Tengah", "Gunung Puyuh"],
  ["kp:32.72.06.1004:joglo", "Kampung Joglo", "Kp Joglo", "Cikundul", "Lembursitu"],
  ["kp:32.72.06.1004:cipanas", "Kampung Cipanas", "Kp Cipanas", "Cikundul", "Lembursitu"],
  ["kp:32.72.06.1004:cikundul-girang", "Kampung Cikundul Girang", "Kp Cikundul Girang", "Cikundul", "Lembursitu"],
  ["kp:32.72.04.1005:benteng-babakan", "Kampung Benteng Babakan", "Kp Benteng Babakan", "Benteng", "Warudoyong"],
  ["kp:32.72.06.1004:cicadas", "Kampung Cicadas", "Kp Cicadas", "Cikundul", "Lembursitu"],
  ["kp:32.72.06.1004:cikundul-hilir", "Kampung Cikundul Hilir", "Kp Cikundul Hilir", "Cikundul", "Lembursitu"],
  ["kp:32.02.33.2001:tando", "Kampung Tando", "Kp Tando", "Pasirhalang", "Sukaraja"],
  ["kp:32.02.33.2008:pamoyanan", "Kampung Pamoyanan", "Kp Pamoyanan", "Selawangi", "Sukaraja"],
  ["kp:32.02.33.2008:pangkalan", "Kampung Pangkalan", "Kp Pangkalan", "Selawangi", "Sukaraja"],
  ["kp:32.02.33.2008:cibeureum-wetan", "Kampung Cibeureum Wetan", "Kp Cibeureum Wetan", "Selawangi", "Sukaraja"],
  ["kp:32.02.33.2008:nagrak", "Kampung Nagrak", "Kp Nagrak", "Selawangi", "Sukaraja"],
  ["kp:32.02.33.2001:neglasari", "Kampung Neglasari", "Kp Neglasari", "Pasirhalang", "Sukaraja"],
  ["kp:32.02.35.2002:cibenteng", "Kampung Cibenteng", "Kp Cibenteng", "Cipurut", "Cireunghas"],
  ["kp:32.02.35.2002:gandasoli", "Kampung Gandasoli", "Kp Gandasoli", "Cipurut", "Cireunghas"],
  ["kp:32.02.30.2003:sukajadi", "Kampung Sukajadi", "Kp Sukajadi", "Muaradua", "Kadudampit"],
  ["kp:32.02.29.2012:babakan-jampang", "Kampung Babakan Jampang", "Kp Babakan Jampang", "Kutasirna", "Cisaat"],
  ["kp:32.02.29.2006:pangkalan", "Kampung Pangkalan", "Kp Pangkalan", "Babakan", "Cisaat"],
  ["kp:32.02.29.2011:cirenged", "Kampung Cirenged", "Kp Cirenged", "Cibolang Kaler", "Cisaat"],
  ["kp:32.02.29.2003:rambay-kaler", "Kampung Rambay Kaler", "Kp Rambay Kaler", "Sukamanah", "Cisaat"],
  ["kp:32.02.29.2002:cihingkik", "Kampung Cihingkik", "Kp Cihingkik", "Sukasari", "Cisaat"]
];

test("each new public area name and short alias stays inside the suggestion contract", () => {
  const index = createCombinedSearch({ path, origin, searchLandmarks: localLandmarkSuggestions });
  try {
    for (const [id, name, alias, desa, kecamatan] of nextBatch) {
      for (const q of [`${name} ${desa}`, `${alias} ${desa} ${kecamatan}`]) {
        const matches = index.lookup(q);
        const hit = matches.filter((x) => x.placeId === 'area:' + id);
        assert.equal(hit.length, 1, q);
        assert.ok(matches.length <= 3, q);
        assert.equal(hit[0].source, 'local-area', q);
        assert.equal(hit[0].requiresPinConfirmation, true, q);
        assert.ok(!('latitude' in hit[0]) && !('longitude' in hit[0]), q);
      }
    }
    for (const q of ['Gang Langgeng Jaya I Cikondang', 'Gg Langgeng Jaya 2 Cikondang', 'Gang Langgeng Jaya III Cikondang'])
      assert.equal(index.lookup(q).length, 1, q);
    assert.deepEqual(index.lookup('Gang Langgeng Jaya 11 Cikondang'), []);
    assert.equal(index.lookup('Gang Pesantren Gunungpuyuh').length, 1);
    assert.equal(index.lookup('Kp Cidadap').length, 2);
  } finally { index.close(); }
});
