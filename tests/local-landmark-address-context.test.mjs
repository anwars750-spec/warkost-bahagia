import assert from "node:assert/strict";
import test from "node:test";
import { localLandmarkSuggestions } from "../lib/local-landmarks.mjs";
import { localAreaAndLandmarkSuggestions } from "../lib/local-area-search.mjs";

const origin = { latitude: -6.9217, longitude: 106.9272 };
test("landmark and address parts resolve to the same stable local ID", () => {
  const exact = localLandmarkSuggestions("Mie Ayam Bento", origin)[0];
  assert.ok(exact);
  for (const query of [
    "Bento", "Bento Mayawati", "Mayawati Bento", "Bento Maya",
    "Mayawati No 59 Bento", "BENTO, Jl. Mayawati No.59",
  ]) {
    const rows = localLandmarkSuggestions(query, origin);
    assert.ok(rows.length <= 3, query);
    assert.equal(rows.filter((row) => row.placeId === exact.placeId).length, 1, query);
    assert.deepEqual(rows[0], exact, query);
  }
});
test("wrong address or school number cannot resolve to a substitute pin", () => {
  for (const query of [
    "Bento Goalpara", "Mayawati No 5 Bento",
    "SDN 2 Cidadap", "SDN 9 Cidadap Limbangan",
  ]) assert.deepEqual(localLandmarkSuggestions(query, origin), [], query);
});
test("combined search distinguishes same-name kampung without assigning pins", () => {
  const matches = ["Limbangan", "Kutasirna"].map((v) => {
    const [row, extra] = localAreaAndLandmarkSuggestions("Kp Cidadap " + v, origin);
    assert.equal(extra, undefined);
    assert.match(row.address, new RegExp(v));
    assert.equal(row.requiresPinConfirmation, true);
    assert.equal(row.latitude, undefined);
    assert.equal(row.longitude, undefined);
    return row.placeId;
  });
  assert.equal(new Set(matches).size, 2);
});
