import { withLocalAreaPreview } from "./local-area-focus.mjs";
import { localAreaAndLandmarkSuggestions } from "./local-area-search.mjs";
import { createHmac } from "node:crypto";
import { currentUser } from "./auth.mjs";
import { operationalSettings } from "./delivery.mjs";
import { DomainError } from "./domain.mjs";
import { assertSameOrigin, readJsonBody } from "./request.mjs";
import * as store from "./store.mjs";
import {
  externalGeoEnabled,
  geoUsage,
  GeoBrakeError,
  reserveGeoCredit,
  settleGeoCredit,
  trustedIpHash,
  unavailable,
} from "./geo-credit-brake.mjs";
import {
  isSchoolCategoryQuery,
  normalizeLocationQuery,
  SEARCH_RESULT_LIMIT,
  validLocationQuery,
} from "./location-search.mjs";

import {
  localLandmarkSearchEnabled,
  localLandmarkSuggestions,
} from "./local-landmarks.mjs";

const attemptPattern =
  /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const out = (data, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function suggestions(payload) {
  if (!Array.isArray(payload?.results)) throw unavailable();
  return payload.results.slice(0, SEARCH_RESULT_LIMIT).flatMap((item) => {
    if (
      item?.country_code !== "id" ||
      !Number.isFinite(item.lat) ||
      !Number.isFinite(item.lon) ||
      Math.abs(item.lat) > 90 ||
      Math.abs(item.lon) > 180 ||
      typeof item.formatted !== "string" ||
      !item.formatted.trim() ||
      typeof item.place_id !== "string" ||
      !item.place_id
    )
      return [];
    const broad = ["suburb", "district", "postcode", "city", "county", "state", "country", "locality", "street", "unknown"].includes(item.result_type)
      || ["match_by_city_or_disrict", "match_by_city_or_district", "match_by_country_or_state", "match_by_postcode", "match_by_street"].includes(item.rank?.match_type);
    return [
      {
        ...(broad ? { requiresPinConfirmation: true } : {}),
        placeId: item.place_id.slice(0, 512),
        name: (typeof item.name === "string" && item.name.trim()
          ? item.name
          : item.formatted
        ).slice(0, 200),
        address: item.formatted.slice(0, 400),
        ...(!broad ? { latitude: item.lat, longitude: item.lon } : {}),
      },
    ];
  });
}

async function readSearchInput(request, localSearch = false) {
  const body = await readJsonBody(request);
  const query = normalizeLocationQuery(body.query);
  // New clients must never spend provider credits from ordinary typing,
  // including while an operator has disabled the landmark index.
  const localOnly =
    body.lookupMode === "local-first" ||
    (localSearch && body.lookupMode !== "fallback");
  if (
    (!validLocationQuery(query) &&
      !(localOnly && isSchoolCategoryQuery(query))) ||
    typeof body.attemptId !== "string" ||
    !attemptPattern.test(body.attemptId)
  )
    throw new DomainError(
      "Masukkan minimal tiga huruf atau angka dan mulai pencarian yang valid.",
      400,
    );
  return { query, attemptId: body.attemptId.toLowerCase(), localOnly };
}

export function createAutocompleteHandler({
  transport = null,
  env = process.env,
} = {}) {
  // Successful autocomplete responses only. Keep at most one minute of
  // account-scoped results in memory, never persist search text or addresses.
  const cache = new Map();
  return async (request) => {
    try {
      if (
        !request.headers.get("origin") ||
        request.headers.get("sec-fetch-site") === "cross-site"
      )
        throw new DomainError("Asal permintaan tidak diizinkan", 403);
      assertSameOrigin(request);
      const user = await currentUser(request);
      if (!user) throw new DomainError("Silakan masuk terlebih dahulu", 401);
      if (user.role !== "CUSTOMER") throw new DomainError("Akses ditolak", 403);

      const localSearch = localLandmarkSearchEnabled(env);
      const key = env.GEOAPIFY_API_KEY?.trim();
      const providerEnabled =
        externalGeoEnabled(env) &&
        Boolean(key) &&
        typeof transport === "function";
      const input = await readSearchInput(request, localSearch).catch(
        (error) => {
          if (!localSearch && !providerEnabled && error instanceof DomainError)
            throw unavailable();
          throw error;
        },
      );
      let origin;
      if (localSearch) {
        ({ origin } = await operationalSettings(store));
        const areaEnabled = env.WARKOST_LOCAL_AREA_ENABLED === "true";
        const matches = areaEnabled
          ? localAreaAndLandmarkSuggestions(input.query, origin)
          : localLandmarkSuggestions(input.query, origin);
        if (request.signal.aborted) throw unavailable();
        if (matches.length) {
          const points = matches.filter(item => !item.requiresPinConfirmation);
          if (input.localOnly)
            return out({ suggestions: matches.map(withLocalAreaPreview), ...(points.length === 0 ? { canSearchMaps: true } : {}) });
          if (points.length) return out({ suggestions: points });
        }
      }
      if (input.localOnly) {
        return out({
          suggestions: [],
          canSearchMaps: validLocationQuery(input.query),
        });
      }

      // No provider requests unless the route supplies a transport, the
      // deployment is approved, and a server-side key is configured.
      if (!providerEnabled) throw unavailable();
      const ipHash = trustedIpHash(request, env);
      const { query, attemptId } = input;
      if (!origin) ({ origin } = await operationalSettings(store));
      const cacheKey = createHmac("sha256", env.SESSION_SECRET)
        .update(
          JSON.stringify([user.id, origin, query.toLocaleLowerCase("id-ID")]),
        )
        .digest("hex");
      const cached = cache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now())
        return out({ suggestions: cached.result });
      const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
      url.search = new URLSearchParams({
        text: query,
        format: "json",
        limit: String(SEARCH_RESULT_LIMIT),
        filter: "countrycode:id",
        bias: `proximity:${origin.longitude},${origin.latitude}`,
        apiKey: key,
      });
      if (request.signal.aborted) throw unavailable();
      const id = await reserveGeoCredit({
        endpoint: "autocomplete",
        userId: user.id,
        ipHash,
        attemptId,
      });
      let result;
      try {
        const response = await transport(url, {
          method: "GET",
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(4000),
        });
        if (!response.ok) throw unavailable();
        result = suggestions(await response.json());
      } catch {
        // Provider errors may contain the URL, API key or the search query.
        throw unavailable();
      } finally {
        await settleGeoCredit(id, result !== undefined);
      }
      const expiresAt = Date.now() + 60_000;
      if (cache.size >= 64) cache.delete(cache.keys().next().value);
      cache.set(cacheKey, { result, expiresAt });
      setTimeout(() => {
        if (cache.get(cacheKey)?.expiresAt === expiresAt)
          cache.delete(cacheKey);
      }, 60_000).unref();
      return out({ suggestions: result });
    } catch (error) {
      if (error instanceof GeoBrakeError)
        return out({ error: error.message, code: error.code }, error.status);
      if (error instanceof DomainError)
        return out({ error: error.message }, error.status);
      return out({ error: unavailable().message, code: "UNAVAILABLE" }, 503);
    }
  };
}

export async function getOwnerGeoUsage(
  request,
  { transportConfigured = false, env = process.env } = {},
) {
  try {
    const user = await currentUser(request);
    if (!user) return out({ error: "Silakan masuk terlebih dahulu" }, 401);
    if (user.role !== "OWNER") return out({ error: "Akses ditolak" }, 403);
    const switchEnabled = externalGeoEnabled(env);
    return out({
      ...(await geoUsage()),
      externalEnabled: Boolean(
        switchEnabled &&
        transportConfigured &&
        env.GEOAPIFY_API_KEY?.trim() &&
        env.GEOLOCATION_TRUST_PROXY === "true" &&
        (env.SESSION_SECRET || "").length >= 32,
      ),
      switchEnabled,
      transportConfigured,
    });
  } catch {
    return out({ error: "Data penggunaan lokasi belum tersedia" }, 503);
  }
}
