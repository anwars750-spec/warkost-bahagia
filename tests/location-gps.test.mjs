import test from "node:test";
import assert from "node:assert/strict";
import {
  gpsCandidate,
  gpsQuoteNeedsManualCheck,
} from "../lib/location-gps.mjs";

test("GPS accepts a fresh accurate sample, not stale, coarse or malformed locations", () => {
  const now = 1700000000000;
  const position = {
    coords: { latitude: -6.92, longitude: 106.92, accuracy: 28.5 },
    timestamp: now,
  };
  assert.deepEqual(gpsCandidate(position, now), {
    latitude: -6.92,
    longitude: 106.92,
    accuracyMeters: 29,
  });
  assert.equal(
    gpsCandidate({ ...position, timestamp: now - 21000 }, now),
    null,
  );
  for (const accuracy of [51, 250, -1, NaN, undefined])
    assert.equal(
      gpsCandidate(
        { ...position, coords: { ...position.coords, accuracy } },
        now,
      ),
      null,
    );
  assert.equal(
    gpsCandidate(
      { ...position, coords: { ...position.coords, latitude: 300 } },
      now,
    ),
    null,
  );
});

test("GPS near free-delivery and service edges needs a manual pin", () => {
  const quote = (distance_km) => ({
    distance_km,
    free_radius_km: 3,
    max_radius_km: 10,
  });
  for (const km of [2.99, 3.018, 9.998, 10.012])
    assert.equal(gpsQuoteNeedsManualCheck(30, quote(km)), true);
  for (const km of [2.95, 3.05, 6, 9.95])
    assert.equal(gpsQuoteNeedsManualCheck(30, quote(km)), false);
  assert.equal(gpsQuoteNeedsManualCheck(null, quote(3)), false);
});
