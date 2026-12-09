import assert from "node:assert/strict";
import { test } from "node:test";
import osm from "../lib/landmarks-batch2-osm.json" with { type: "json" };
import overture from "../lib/landmarks-batch2-overture.json" with { type: "json" };
import references from "../lib/landmarks-batch2-reference.json" with { type: "json" };
import { haversineMeters } from "../lib/delivery.mjs";
import { localLandmarkSuggestions } from "../lib/local-landmarks.mjs";

const origin = { latitude: -6.9217, longitude: 106.9272 };
const all = [...osm, ...overture, ...references];

test("Batch 2 retains 400 approved records, with one explicit conflict held", () => {
  assert.equal(all.length, 400);
  assert.equal(new Set(all.map((row) => row.id)).size, 400);
  assert.equal(all.filter((row) => row.category === "Perumahan").length, 56);
  for (const sector of ["Utara", "Timur", "Selatan", "Barat"])
    assert.equal(all.filter((row) => row.sector === sector).length, 100);
  const held = all.filter((row) => row.status === "held");
  assert.deepEqual(
    held.map((row) => row.name),
    ["Kecamatan Citamiang"],
  );
  assert.ok(held.every((row) => row.latitude === undefined));
  assert.deepEqual(localLandmarkSuggestions("Kecamatan Citamiang", origin), []);
  const coords = new Set();
  for (const row of all.filter((item) => item.status !== "held")) {
    const key = row.latitude.toFixed(6) + "," + row.longitude.toFixed(6);
    assert.ok(!coords.has(key), row.name);
    coords.add(key);
    assert.ok(haversineMeters(origin, row) <= 10000, row.name);
    const actual = localLandmarkSuggestions(row.name, origin);
    assert.ok(actual.length <= 3);
    const hit = actual.find((item) => item.placeId === "local:" + row.id);
    assert.ok(hit, row.name);
    assert.equal(hit.latitude, row.latitude);
    assert.equal(hit.longitude, row.longitude);
  }
  assert.equal(coords.size, 399);
});

test("a new housing alias selects the complex, not an unrelated partial hit", () => {
  const [goalpara] = localLandmarkSuggestions("Goalpara Hills", origin);
  assert.equal(goalpara.name, "Goalpara Hills Tahap 2");
  assert.deepEqual(
    [goalpara.latitude, goalpara.longitude],
    [-6.881125776389759, 106.96891806854471],
  );
  assert.deepEqual(
    localLandmarkSuggestions("Goalpara Hills", {
      latitude: -6.2,
      longitude: 106.8,
    }),
    [],
  );
});

test("Goalpara offers two existing pins without widening other broad queries", () => {
  for (const query of ["goalpara", " Goalpara ", "GOALPARA"]) {
    const suggestions = localLandmarkSuggestions(query, origin);
    assert.deepEqual(
      suggestions.map(({ name }) => name),
      ["Goalpara Hills Tahap 2", "SD Negeri Cidadap I"],
    );
    assert.deepEqual(
      suggestions[0],
      localLandmarkSuggestions("Goalpara Hills", origin)[0],
    );
    assert.deepEqual(
      suggestions[1],
      localLandmarkSuggestions("SDN 1 Cidadap", origin)[0],
    );
  }
  assert.deepEqual(
    localLandmarkSuggestions("Goalpara", {
      latitude: -6.2,
      longitude: 106.8,
    }),
    [],
  );
  assert.deepEqual(localLandmarkSuggestions("Limbangan", origin), []);
  assert.deepEqual(localLandmarkSuggestions("Cidadap 99", origin), []);
  assert.equal(localLandmarkSuggestions("SD", origin).length, 3);
});
