import { test } from "node:test";
import assert from "node:assert/strict";
import { localLandmarkPilotEnabled, localLandmarkSuggestions } from "../lib/local-landmarks.mjs";

const origin = { latitude: -6.9217, longitude: 106.9272 };

test("pilot is fail-closed outside explicitly selected isolated environment", () => {
  assert.equal(localLandmarkPilotEnabled({}), false);
  for (const DEPLOYMENT_ENV of ["production", "staging", "development", "test"]) {
    assert.equal(localLandmarkPilotEnabled({ DEPLOYMENT_ENV, WARKOST_LOCAL_LANDMARK_PILOT: "true" }), false);
  }
  assert.equal(localLandmarkPilotEnabled({ DEPLOYMENT_ENV: "local-landmark-uat" }), false);
  assert.equal(localLandmarkPilotEnabled({ DEPLOYMENT_ENV: "local-landmark-uat", WARKOST_LOCAL_LANDMARK_PILOT: "true" }), true);
});

test("exact local aliases distinguish schools and find a public perumahan gate", () => {
  assert.deepEqual(localLandmarkSuggestions("SDN 1 Cidadap Goalpara", origin).map(x => x.placeId), ["local:sd-cidadap-1-limbangan"]);
  assert.deepEqual(localLandmarkSuggestions("SDN Cidadap III", origin).map(x => x.placeId), ["local:sd-cidadap-3-limbangan"]);
  const matches = localLandmarkSuggestions("pesona limbangan", origin);
  assert.equal(matches.length, 1);
  assert.deepEqual([matches[0].latitude, matches[0].longitude], [-6.88721, 106.964242]);
  assert.match(matches[0].address, /Cocokkan pin/);
  assert.deepEqual(Object.keys(matches[0]).sort(), ["address", "latitude", "longitude", "name", "placeId", "source"]);
});

test("broad, held, mismatched and out-of-radius points do not get a default pin", () => {
  for (const q of ["Cidadap", "Goalpara Hills", "SDN 2 Cidadap", "SDN 1 Cidadap Padasenang", "Pesona"]) {
    assert.deepEqual(localLandmarkSuggestions(q, origin), []);
  }
  assert.deepEqual(localLandmarkSuggestions("pesona limbangan", { latitude: -6.2, longitude: 106.8 }), []);
});
