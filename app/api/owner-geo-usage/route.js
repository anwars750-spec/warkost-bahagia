import { getOwnerGeoUsage } from "../../../lib/geo-location-api.mjs";
export const runtime = "nodejs";
export function GET(request) {
  return getOwnerGeoUsage(request, { transportConfigured: true });
}
