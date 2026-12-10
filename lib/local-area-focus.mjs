import refs from "./local-area-focus-data.json" with { type: "json" };

// An area preview is for the map viewport only. It must not supply the
// top-level latitude/longitude consumed by the delivery quote.
export function withLocalAreaPreview(item) {
  if (item?.source !== "local-area" || item.requiresPinConfirmation !== true)
    return item;
  const id = String(item.placeId || "").slice(5);
  const code = id === "gang:32.72.02:ajid-2"
    ? "ajid-2-context"
    : id.match(/(?:^|:)(\d\d\.\d\d\.\d\d\.\d{4})(?=:|$)/)?.[1] ?? id;
  const entry = Object.hasOwn(refs, code) && refs[code];
  if (!entry) return item;
  const [latitude, longitude, minKm, maxKm, context] = entry;
  return { ...item, areaPreview: { latitude, longitude, minKm, maxKm, context } };
}
