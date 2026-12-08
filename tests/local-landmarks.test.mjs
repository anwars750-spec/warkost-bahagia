import { test } from "node:test";
import assert from "node:assert/strict";
import {
  localLandmarkPilotEnabled,
  localLandmarkSearchEnabled,
  localLandmarkSuggestions,
} from "../lib/local-landmarks.mjs";

const origin = { latitude: -6.9217, longitude: 106.9272 };

test("pilot is fail-closed outside explicitly selected isolated environment", () => {
  assert.equal(localLandmarkPilotEnabled({}), false);
  for (const DEPLOYMENT_ENV of [
    "production",
    "staging",
    "development",
    "test",
  ]) {
    assert.equal(
      localLandmarkPilotEnabled({
        DEPLOYMENT_ENV,
        WARKOST_LOCAL_LANDMARK_PILOT: "true",
      }),
      false,
    );
  }
  assert.equal(
    localLandmarkPilotEnabled({ DEPLOYMENT_ENV: "local-landmark-uat" }),
    false,
  );
  assert.equal(
    localLandmarkPilotEnabled({
      DEPLOYMENT_ENV: "local-landmark-uat",
      WARKOST_LOCAL_LANDMARK_PILOT: "true",
    }),
    true,
  );
});

test("exact local aliases distinguish schools and find a public perumahan gate", () => {
  assert.deepEqual(
    localLandmarkSuggestions("SDN 1 Cidadap Goalpara", origin).map(
      (x) => x.placeId,
    ),
    ["local:sd-cidadap-1-limbangan"],
  );
  assert.deepEqual(
    localLandmarkSuggestions("SDN Cidadap III", origin).map((x) => x.placeId),
    ["local:sd-cidadap-3-limbangan"],
  );
  const matches = localLandmarkSuggestions("pesona limbangan", origin);
  assert.equal(matches.length, 1);
  assert.deepEqual(
    [matches[0].latitude, matches[0].longitude],
    [-6.88721, 106.964242],
  );
  assert.match(matches[0].address, /Cocokkan pin/);
  assert.deepEqual(Object.keys(matches[0]).sort(), [
    "address",
    "latitude",
    "longitude",
    "name",
    "placeId",
    "source",
  ]);
});

test("broad, held, mismatched and out-of-radius points do not get a default pin", () => {
  for (const q of [
    "Cidadap",
    "Alamat Fiktif Tanpa Patokan 90210",
    "SDN 2 Cidadap",
    "SDN 1 Cidadap Padasenang",
    "Pesona",
  ]) {
    assert.deepEqual(localLandmarkSuggestions(q, origin), []);
  }
  assert.deepEqual(
    localLandmarkSuggestions("pesona limbangan", {
      latitude: -6.2,
      longitude: 106.8,
    }),
    [],
  );
});

test("pilot includes representative points in all four radial sectors", () => {
  const examples = new Map([
    ["Terminal Parungseah", 0],
    ["SDN 1 Cidadap Goalpara", 1],
    ["PKM Cikundul", 2],
    ["Griya Mangkalaya II", 3],
  ]);
  for (const [query, expectedSector] of examples) {
    const rows = localLandmarkSuggestions(query, origin);
    assert.equal(rows.length, 1, query);
    const { latitude, longitude } = rows[0];
    const direction =
      (Math.atan2(
        (longitude - origin.longitude) * Math.cos((latitude * Math.PI) / 180),
        latitude - origin.latitude,
      ) *
        180) /
      Math.PI;
    assert.equal(Math.floor(((direction + 405) % 360) / 90), expectedSector);
    assert.equal(rows[0].source, "local-landmark");
  }
});

test("SD category recommends only curated elementary schools nearby, not an auto-selected pin", () => {
  const ids = [
    "local:sd-cidadap-3-limbangan",
    "local:sd-gintung-limbangan",
    "local:sd-cidadap-1-limbangan",
  ];
  for (const q of ["SD", "sdn", "SD Negeri", "Sekolah Dasar"]) {
    assert.deepEqual(
      localLandmarkSuggestions(q, origin).map((x) => x.placeId),
      ids,
    );
  }
  assert.deepEqual(localLandmarkSuggestions("S", origin), []);
});

test("production index requires a separate explicit switch", () => {
  const switchOn = { WARKOST_LOCAL_LANDMARK_PRODUCTION_ENABLED: "true" };
  assert.equal(localLandmarkSearchEnabled(switchOn), false);
  assert.equal(
    localLandmarkSearchEnabled({ ...switchOn, DEPLOYMENT_ENV: "staging" }),
    false,
  );
  assert.equal(
    localLandmarkSearchEnabled({ DEPLOYMENT_ENV: "production" }),
    false,
  );
  assert.equal(
    localLandmarkSearchEnabled({ ...switchOn, DEPLOYMENT_ENV: "production" }),
    true,
  );
});
