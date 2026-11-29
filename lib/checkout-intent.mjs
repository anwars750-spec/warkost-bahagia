// Browser-only recovery metadata: no cart/address/notes or credentials persisted.
const slot = (id) => {
  if (!Number.isSafeInteger(Number(id)) || Number(id) < 1)
    throw Error("Customer checkout tidak valid");
  return "warkost.checkout.intent.v1:" + Number(id);
};
export async function recoverCheckoutIntent(storage, customerId, signature, cryptography = globalThis.crypto) {
  const name = slot(customerId);
  const digest = await cryptography.subtle.digest("SHA-256", new TextEncoder().encode(signature));
  const fingerprint = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
  try {
    const existing = JSON.parse(storage.getItem(name) || "null");
    if (existing?.fingerprint === fingerprint && /^[a-f0-9-]{36}$/.test(existing.key)) return existing;
    const next = { fingerprint, key: cryptography.randomUUID() };
    const value = JSON.stringify(next);
    storage.setItem(name, value);
    if (storage.getItem(name) !== value) throw Error();
    return next;
  } catch {
    throw Error("Penyimpanan checkout tidak tersedia. Aktifkan penyimpanan browser sebelum memesan.");
  }
}
export function clearCheckoutIntent(storage, customerId, key) {
  try {
    const name = slot(customerId);
    if (JSON.parse(storage.getItem(name) || "null")?.key === key) storage.removeItem(name);
  } catch { /* A confirmed response is still authoritative; retain/replay is safer than another charge. */ }
}
