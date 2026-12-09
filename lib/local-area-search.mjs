import { DatabaseSync } from 'node:sqlite';
import path from "node:path";
import { localLandmarkSuggestions } from "./local-landmarks.mjs";

const prefixToKind = new Map([
  ["kp", "kampung"], ["kampung", "kampung"], ["desa", "desa"],
  ["kel", "kelurahan"], ["kelurahan", "kelurahan"], ["gg", "gang"], ["gang", "gang"],
]);
export function createCombinedSearch({ path, searchLandmarks, origin }) {
  const db = new DatabaseSync(path,{readOnly:true});
  const search = db.prepare(`
    SELECT s.id, s.nama, s.jenis, s.desa, s.kecamatan, s.wilayah
    FROM pencarian JOIN saran s ON s.rowid=pencarian.rowid
    WHERE pencarian MATCH ? AND (? IS NULL OR s.jenis=?)
    ORDER BY (pencarian.nama = ?) DESC, bm25(pencarian,12.0,5.0,0.7), s.nama, s.id
    LIMIT ?
  `);
  return {
    lookup(query, currentOrigin = origin) {
      const words = query.slice(0,160).normalize("NFKD").toLowerCase().match(/[a-z0-9]+/g)?.slice(0,8) || [];
      const kind = prefixToKind.get(words[0]) || null;
      if (kind && words.length === 1) return [];
      const landmarks = kind ? [] : searchLandmarks(query, currentOrigin);
      if (landmarks.length >= 3 || words.join("").length < 3) return landmarks.slice(0,3);
      // A numbered gang is a distinct address hint: 1 must not match 11
      // and Roman I must not match Roman II. Text words still allow prefixes.
      const q = words.map((t) => {
        const exact = /^\d+$/.test(t) || (kind === "gang" && /^(i|ii|iii|iv|v|vi|vii|viii|ix|x)$/.test(t));
        return `"${t}"${exact ? "" : "*"}`;
      }).join(" AND ");
      const areas = search.all(q,kind,kind,words.join(" "),3-landmarks.length).map(r=>({
        placeId:"area:"+r.id, name:r.nama, kind:r.jenis, source:"local-area",
        address:[r.desa,r.kecamatan,r.wilayah].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(", "),
        requiresPinConfirmation:true,
      }));
      return [...landmarks,...areas];
    },
    close(){db.close();}
  };
}

let instance;
export function localAreaAndLandmarkSuggestions(query, origin) {
  // The index covers the original dispatch point only. If the outlet moves,
  // keep the live landmark behavior until a new area index is rebuilt.
  if (Math.abs(origin.latitude + 6.9217) > 0.00001 ||
      Math.abs(origin.longitude - 106.9272) > 0.00001)
    return localLandmarkSuggestions(query, origin);
  try {
    instance ??= createCombinedSearch({
      path: path.join(process.cwd(), "lib", "local-area-index.sqlite"),
      searchLandmarks: localLandmarkSuggestions,
    });
    return instance.lookup(query, origin);
  } catch {
    return localLandmarkSuggestions(query, origin);
  }
}
