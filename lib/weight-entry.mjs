const LIMIT = BigInt(Number.MAX_SAFE_INTEGER);
export function parseStockEntry(raw, unit, { signed = false, min = 0 } = {}) {
  const text = String(raw ?? "").trim();
  const match = (unit === "KG" ? /^([+-]?)([0-9]{1,16})(?:[.,]([0-9]{1,3}))?$/ : /^([+-]?)([0-9]{1,16})$/).exec(text);
  if (!match || !["PCS", "GRAM", "KG"].includes(unit) || (!signed && match[1])) throw new RangeError("Isi jumlah yang valid; kg menerima maksimal 3 angka desimal.");
  let amount = BigInt(match[2]);
  if (unit === "KG") amount = amount * 1000n + BigInt((match[3] || "").padEnd(3, "0"));
  if (match[1] === "-") amount = -amount;
  if (amount > LIMIT || amount < -LIMIT || amount < BigInt(min)) throw new RangeError("Jumlah di luar batas yang diizinkan.");
  return Number(amount);
}
export function stockEntryText(grams, unit) {
  if (unit !== "KG") return String(grams);
  const value = BigInt(grams);
  const absolute = value < 0n ? -value : value;
  const fraction = String(absolute % 1000n).padStart(3, "0").replace(/0+$/, "");
  return (value < 0n ? "-" : "") + String(absolute / 1000n) + (fraction ? "," + fraction : "");
}
export function stockEntryLabel(unit) {
  return unit === "KG" ? "kg" : unit === "GRAM" ? "g" : "pcs";
}

export const MINIMUM_KG_ORDER_GRAMS = 1000;
export function productMinimumGrams(raw, unit) {
  const minimum = parseStockEntry(raw, unit, { min: 1 });
  if (unit === "KG") assertKgPurchaseMinimum("GRAM", minimum);
  return minimum;
}
export function assertKgPurchaseMinimum(unit, minimum) {
  if (unit !== "GRAM" || !Number.isSafeInteger(minimum) || minimum < MINIMUM_KG_ORDER_GRAMS)
    throw new RangeError("Minimum pembelian untuk satuan kg adalah 1 kg.");
}
export function quantityOnUnitChange(key, raw, from, to, isNew = false) {
  let value = parseStockEntry(raw, from, { min: key === "lowStockThreshold" ? 0 : 1 });
  if (to === "KG" && (
    key === "minimumOrderQuantity" ||
    (isNew && from !== "KG" && value === 1 && ["priceUnitQuantity", "orderStepQuantity"].includes(key))
  )) value = Math.max(value, MINIMUM_KG_ORDER_GRAMS);
  return stockEntryText(value, to);
}
