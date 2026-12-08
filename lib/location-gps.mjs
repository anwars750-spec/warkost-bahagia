export const GPS_MAX_ACCURACY_METERS = 50;
export const GPS_MAX_AGE_MS = 20_000;

export function gpsCandidate(position, now = Date.now()) {
  const { latitude, longitude, accuracy } = position?.coords ?? {};
  const timestamp = position?.timestamp;
  if (
    !Number.isFinite(latitude) ||
    Math.abs(latitude) > 90 ||
    !Number.isFinite(longitude) ||
    Math.abs(longitude) > 180 ||
    !Number.isFinite(accuracy) ||
    accuracy < 0 ||
    accuracy > GPS_MAX_ACCURACY_METERS ||
    !Number.isFinite(timestamp) ||
    timestamp > now + 5000 ||
    now - timestamp > GPS_MAX_AGE_MS
  )
    return null;
  return { latitude, longitude, accuracyMeters: Math.ceil(accuracy) };
}

export function gpsQuoteNeedsManualCheck(accuracyMeters, quote) {
  if (!Number.isFinite(accuracyMeters) || !Number.isFinite(quote?.distance_km))
    return false;
  const distance = quote.distance_km * 1000;
  return [quote.free_radius_km, quote.max_radius_km].some(
    (edge) =>
      Number.isFinite(edge) &&
      Math.abs(distance - edge * 1000) <= accuracyMeters + 1,
  );
}
