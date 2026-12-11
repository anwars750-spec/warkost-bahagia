import batch8Reviewed from "./landmarks-batch8-reviewed.json" with { type: "json" };
import batch9Reviewed from "./landmarks-batch9-reviewed.json" with { type: "json" };
import batch10Reviewed from "./landmarks-batch10-reviewed.json" with { type: "json" };
import priorityDec10 from "./landmarks-priority-dec10.json" with { type: "json" };
import batch3Osm from "./landmarks-batch3-osm.json" with { type: "json" };
import batch3Overture from "./landmarks-batch3-overture.json" with { type: "json" };
import batch3Reference from "./landmarks-batch3-reference.json" with { type: "json" };
import batch2Osm from "./landmarks-batch2-osm.json" with { type: "json" };
import batch2Overture from "./landmarks-batch2-overture.json" with { type: "json" };
import batch2Reference from "./landmarks-batch2-reference.json" with { type: "json" };
import { haversineMeters } from "./delivery.mjs";
import {
  isSchoolCategoryQuery,
  SEARCH_RESULT_LIMIT,
} from "./location-search.mjs";

const kmLimitMeters = 10_000;

const landmarks = [
  {
    id: "sd-cidadap-1-limbangan",
    name: "SD Negeri Cidadap I",
    aliases: ["SDN 1 Cidadap", "SDN Cidadap 1", "SDN Cidadap Satu"],
    area: "Goalpara, Limbangan, Sukaraja",
    latitude: -6.8851,
    longitude: 106.9654,
    source:
      "https://referensi.data.kemendikdasmen.go.id/pendidikan/dikdas/020617/3",
  },
  {
    id: "sd-cidadap-3-limbangan",
    name: "SD Negeri Cidadap 3",
    aliases: ["SDN 3 Cidadap", "SDN Cidadap III", "SDN Cidadap Tiga"],
    area: "Jl. Cidadap KM 2, Limbangan, Sukaraja",
    latitude: -6.9002166,
    longitude: 106.9654833,
    source:
      "https://referensi.data.kemendikdasmen.go.id/pendidikan/npsn/20202738",
  },
  {
    id: "sd-gintung-limbangan",
    name: "SD Negeri Gintung",
    aliases: ["SDN Gintung"],
    area: "Jl. Gintung, Limbangan, Sukaraja",
    latitude: -6.897612,
    longitude: 106.972719,
    source:
      "https://referensi.data.kemendikdasmen.go.id/pendidikan/npsn/20203037",
  },
  {
    id: "gerbang-pesona-limbangan",
    name: "Gerbang Perumahan Pesona Limbangan",
    aliases: ["Perum Pesona Limbangan", "Pesona Limbangan"],
    area: "Limbangan, Sukaraja",
    latitude: -6.88721,
    longitude: 106.964242,
    source:
      "https://jdih.kpu.go.id/data-kabko/sukabumi/data_kepkpud/2024kpt32021783.pdf#page=143",
  },
  {
    id: "gerbang-pesona-cigunung",
    name: "Gerbang Perumahan Pesona Cigunung",
    aliases: ["Perum Pesona Cigunung", "Pesona Cigunung"],
    area: "Gunungjaya, Cisaat",
    latitude: -6.888556,
    longitude: 106.899928,
    source:
      "https://jdih.kpu.go.id/data-kabko/sukabumi/data_kepkpud/2024kpt32021783.pdf#page=121",
  },
  {
    id: "terminal-parungseah",
    name: "Terminal Angkot Parungseah",
    aliases: ["Terminal Parungseah"],
    area: "Kp. Renged, Cipetir, Kadudampit",
    latitude: -6.882617,
    longitude: 106.919809,
    source:
      "https://jdih.kpu.go.id/data-kabko/sukabumi/data_kepkpud/2024kpt32021783.pdf#page=134",
  },
  {
    id: "puskesmas-cikundul",
    name: "Puskesmas Cikundul",
    aliases: ["PKM Cikundul"],
    area: "Jl. Merdeka No. 291, Cikundul, Lembur Situ",
    latitude: -6.9759559,
    longitude: 106.9101436,
    source: "https://www.openstreetmap.org/node/12404692497",
  },
  {
    id: "gerbang-mangkalaya-2",
    name: "Gerbang Griya Mangkalaya 2",
    aliases: ["Griya Mangkalaya II", "Perum Griya Mangkalaya 2"],
    area: "Mangkalaya, Gunungguruh",
    latitude: -6.927477907441601,
    longitude: 106.87830817703289,
    source:
      "https://jdih.kpu.go.id/data-kabko/sukabumi/data_kepkpud/2024kpt32021783.pdf#page=129",
  },
];

function normalize(value) {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const index = landmarks.map(({ name, aliases, area, ...details }) => ({
  ...details,
  name,
  area,
  names: [name, ...aliases].map(normalize),
  context: normalize(area).split(" "),
}));

// Single-word suggestions are drawn only from the existing active directory.
function wordList(value) {
  return normalize(value || "")
    .split(" ")
    .filter(Boolean);
}

const singleWordDirectory = [];
function indexWords(point, aliases) {
  singleWordDirectory.push({
    point,
    nameWords: wordList(point.name),
    aliasWords: aliases.flatMap(wordList),
    areaWords: wordList(point.area),
    categoryWords: wordList(point.category),
    variants: [point.name, ...aliases].map(wordList),
  });
}
for (const point of index) indexWords(point, point.names.slice(1));

const addressNoise = new Set([
  "jalan",
  "nomor",
  "kilo",
  "kilometer",
  "provinsi",
]);
// A named place with the same officially labelled neighborhood in its
// address is a stronger one-word area match than distance alone.
const localityLabels = new Set(["desa", "kelurahan", "kel", "kampung", "kp"]);
function singleWordMatches(key, origin) {
  if (
    !/^[\p{L}\p{N}]{3,}$/u.test(key) ||
    !/\p{L}/u.test(key) ||
    addressNoise.has(key)
  )
    return [];

  return singleWordDirectory.flatMap(
    ({ point, nameWords, aliasWords, areaWords, categoryWords }) => {
      const prefix = (words) => words.some((word) => word.startsWith(key));
      const namedLocality = areaWords.some(
        (word, i) => word === key && i > 0 && localityLabels.has(areaWords[i - 1]),
      );
      // A precise name match still wins; use the locality only to distinguish
      // otherwise competing single-word name hits.
      const score = nameWords.includes(key)
        ? namedLocality
          ? 82
          : 80
        : aliasWords.includes(key) || areaWords.includes(key)
          ? 75
          : categoryWords.includes(key)
            ? 65
            : prefix(nameWords)
              ? 60
              : prefix(aliasWords) || prefix(areaWords)
                ? 55
                : prefix(categoryWords)
                  ? 40
                  : 0;
      if (!score) return [];
      const distance = haversineMeters(origin, point);
      return distance <= kmLimitMeters ? [{ point, score, distance }] : [];
    },
  );
}

const directoryByKey = new Map();
for (const [dataset, records] of [
  ["osm", batch2Osm],
  ["overture", batch2Overture],
  ["reference", batch2Reference],
  ["osm", batch3Osm],
  ["overture", batch3Overture],
  ["reference", batch3Reference],
  ["reference", priorityDec10],
  ["osm", batch8Reviewed.filter((row) => row.id.startsWith("b8-osm-"))],
  ["reference", batch8Reviewed.filter((row) => row.id.startsWith("npsn-"))],
  ["osm", batch9Reviewed.filter((row) => row.id.startsWith("b9-osm-"))],
  ["reference", batch9Reviewed.filter((row) => row.id.startsWith("npsn-"))],
  ["osm", batch10Reviewed],
]) {
  for (const row of records) {
    if (row.status === "held") continue;
    const point = { ...row, dataset };
    indexWords(point, row.aliases);
    const name = normalize(point.name);
    const keys = new Set([name, ...row.aliases.map(normalize)]);
    for (const key of keys) {
      if (key.length < 4) continue;
      const entries = directoryByKey.get(key) || [];
      entries.push({ point, exact: key === name });
      directoryByKey.set(key, entries);
    }
  }
}

// The ID is independent of the searchable address. Match all meaningful
// words against one name/alias plus its own address, never another location.
const addressSeparators = new Set(["jl", "jalan", "no", "nomor"]);
const generalNameWords = new Set([
  "sd", "sdn", "negeri", "sekolah", "pt", "cv", "toko", "kantor",
  "perumahan", "kos", "kost", "kampung", "kp", "desa", "kelurahan",
]);

function contextualDirectoryMatches(tokens, origin) {
  const terms = [...new Set(tokens.filter((t) => !addressSeparators.has(t)))];
  if (terms.length < 2 || terms.length > 12) return [];
  const last = terms.at(-1);
  // An address number cannot stand in for the number in a school name
  // or branch. Only treat it as an address number with an explicit marker.
  const addressNumbers = new Set(tokens.filter((token, i) =>
    /^\d+$/.test(token) && ["no", "nomor", "km"].includes(tokens[i - 1]),
  ));
  const matches = (word, t) =>
    word === t ||
    (t === last && t.length >= 3 && /^\p{L}+$/u.test(t) && word.startsWith(t));
  const results = [];
  for (const { point, areaWords, variants } of singleWordDirectory) {
    let best = 0;
    for (const words of variants) {
      let anchor = false;
      let context = 0;
      let exact = 0;
      let matched = true;
      for (const t of terms) {
        const byName = words.some((w) => matches(w, t));
        const byAddress =
          (!/^\d+$/.test(t) || addressNumbers.has(t)) &&
          areaWords.some((w) => matches(w, t));
        if (!byName && !byAddress) {
          matched = false;
          break;
        }
        if (byName && t.length >= 3 && !generalNameWords.has(t) && /\p{L}/u.test(t)) anchor = true;
        if (!byName && byAddress) context++;
        if (words.includes(t) || areaWords.includes(t)) exact++;
      }
      if (matched && anchor && context)
        best = Math.max(best, 70 + Math.min(8, context * 2) + Math.min(8, exact));
    }
    if (!best) continue;
    const distance = haversineMeters(origin, point);
    if (distance <= kmLimitMeters) results.push({ point, score: best, distance });
  }
  return results;
}

function exactDirectoryMatches(key, origin) {
  const rows = directoryByKey.get(key) || [];
  const named = rows.filter(({ exact }) => exact);
  if (!named.length && rows.length !== 1) return [];
  return (named.length ? named : rows).flatMap(({ point, exact }) => {
    const distance = haversineMeters(origin, point);
    return distance <= kmLimitMeters
      ? [{ point, score: exact ? 99 : 90, distance }]
      : [];
  });
}

export function localLandmarkSearchEnabled(env = process.env) {
  return (
    localLandmarkPilotEnabled(env) ||
    (env.DEPLOYMENT_ENV === "production" &&
      env.WARKOST_LOCAL_LANDMARK_PRODUCTION_ENABLED === "true")
  );
}

export function localLandmarkPilotEnabled(env = process.env) {
  return (
    env.DEPLOYMENT_ENV === "local-landmark-uat" &&
    env.WARKOST_LOCAL_LANDMARK_PILOT === "true"
  );
}

export function localLandmarkSuggestions(query, origin) {
  if (
    typeof query !== "string" ||
    !Number.isFinite(origin?.latitude) ||
    !Number.isFinite(origin?.longitude)
  )
    return [];
  const key = normalize(query);
  const schoolCategory = isSchoolCategoryQuery(key);
  const tokens = key.split(" ");
  const significantTokens = tokens.filter((token) => token.length >= 3);
  // Keep multi-word legacy matching strict, especially when school numbers differ.
  const hasSpecificLegacyQuery =
    tokens.length >= 2 && significantTokens.length >= 2;
  const candidates = (schoolCategory || hasSpecificLegacyQuery ? index : [])
    .filter((point) => haversineMeters(origin, point) <= kmLimitMeters)
    .flatMap((point) => {
      const distance = haversineMeters(origin, point);
      if (schoolCategory)
        return point.id.startsWith("sd-")
          ? [{ point, score: 100, distance }]
          : [];
      const score = Math.max(
        0,
        ...point.names.map((name) => {
          if (key === name) return 100;
          const nameTokens = name.split(" ");
          if (
            !tokens.every(
              (token) =>
                nameTokens.includes(token) ||
                (!/^\d+$/.test(token) && point.context.includes(token)),
            )
          )
            return 0;
          if (
            significantTokens.filter((token) => nameTokens.includes(token))
              .length < 2
          )
            return 0;
          return (
            50 + tokens.filter((token) => nameTokens.includes(token)).length
          );
        }),
      );
      return score ? [{ point, score, distance }] : [];
    });
  if (!schoolCategory) {
    candidates.push(...exactDirectoryMatches(key, origin));
    if (tokens.length === 1) {
      const known = new Set(candidates.map(({ point }) => point.id));
      candidates.push(
        ...singleWordMatches(key, origin).filter(
          ({ point }) => !known.has(point.id),
        ),
      );
    } else if (key.length <= 160) {
      candidates.push(...contextualDirectoryMatches(tokens, origin));
    }
  }
  const bestById = new Map();
  for (const match of candidates) {
    if ((bestById.get(match.point.id)?.score ?? -1) < match.score)
      bestById.set(match.point.id, match);
  }
  return [...bestById.values()]
    .sort(
      (a, b) =>
        b.score - a.score ||
        (schoolCategory || tokens.length === 1 ? a.distance - b.distance : 0) ||
        a.point.id.localeCompare(b.point.id),
    )
    .slice(0, SEARCH_RESULT_LIMIT)
    .map(({ point }) => ({
      placeId: `local:${point.id}`,
      name: point.name,
      source: "local-landmark",
      ...(point.dataset ? { dataset: point.dataset } : {}),
      address: `${point.area} · Patokan lokal. Cocokkan pin sebelum digunakan.`,
      latitude: point.latitude,
      longitude: point.longitude,
    }));
}
