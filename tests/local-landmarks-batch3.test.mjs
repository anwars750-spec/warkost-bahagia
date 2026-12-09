import assert from "node:assert/strict";
import { test } from "node:test";
import osm from "../lib/landmarks-batch3-osm.json" with { type: "json" };
import overture from "../lib/landmarks-batch3-overture.json" with { type: "json" };
import schools from "../lib/landmarks-batch3-reference.json" with { type: "json" };
import { localLandmarkSuggestions } from "../lib/local-landmarks.mjs";
import { haversineMeters } from "../lib/delivery.mjs";
const origin = { latitude: -6.9217, longitude: 106.9272 };
test("Batch 3: 400 standalone source-backed entries, all exact and within radius", () => {
  const data = [...osm, ...overture, ...schools];
  assert.equal(data.length, 400);
  assert.equal(new Set(data.map((x) => x.id)).size, 400);
  assert.equal(
    new Set(
      data.map((x) =>
        [x.latitude, x.longitude].map((v) => v.toFixed(6)).join(","),
      ),
    ).size,
    400,
  );
  for (const sector of ["Utara", "Timur", "Selatan", "Barat"])
    assert.equal(data.filter((x) => x.sector === sector).length, 100);
  for (const x of data) {
    assert.ok(x.sourceRef);
    assert.ok(haversineMeters(origin, x) <= 10000, x.name);
    const results = localLandmarkSuggestions(x.name, origin);
    assert.ok(results.length <= 3, x.name);
    const match = results.find((r) => r.placeId === "local:" + x.id);
    assert.ok(match, x.name);
    assert.deepEqual(
      [match.latitude, match.longitude],
      [x.latitude, x.longitude],
    );
  }
});
test("Goalpara keeps its established matches; newly indexed schools are distinguishable", () => {
  const list = (q) => localLandmarkSuggestions(q, origin).map((x) => x.name);
  assert.deepEqual(list("Goalpara"), [
    "Goalpara Hills Tahap 2",
    "SD Negeri Cidadap I",
    "SD Negeri Cisarua",
  ]);
  assert.deepEqual(list("SDN 2 Cidadap Goalpara"), ["SD Negeri Cidadap II"]);
  assert.deepEqual(list("SD"), [
    "SD Negeri Cidadap 3",
    "SD Negeri Gintung",
    "SD Negeri Cidadap I",
  ]);
  assert.deepEqual(list("Kecamatan Citamiang"), []);
});
