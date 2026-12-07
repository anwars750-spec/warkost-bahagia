const ORIGIN = "https://api.geoapify.com";
const PATH = "/v1/geocode/autocomplete";
const MAX_RESPONSE_BYTES = 64 * 1024;

export function createGeoapifyAutocompleteTransport(
  fetcher = (...args) => globalThis.fetch(...args),
) {
  return async (target, { signal } = {}) => {
    const url = new URL(target);
    if (
      url.origin !== ORIGIN || url.pathname !== PATH || url.username ||
      url.password || url.hash || !url.searchParams.get("apiKey")
    ) throw new Error("Tujuan pencarian lokasi tidak diizinkan");
    // Deliberately one outbound attempt per ledger reservation. Never forward
    // browser headers or log this URL: it contains the key and query.
    const response = await fetcher(url, {
      method: "GET",
      redirect: "error",
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { ok: false };
    }
    const body = response.body?.getReader();
    if (!body) throw new Error("Respons pencarian lokasi kosong");
    const text = new TextDecoder("utf-8", { fatal: true });
    let total = 0;
    let data = "";
    try {
      while (true) {
        const { done, value } = await body.read();
        if (done) break;
        total += value.byteLength;
        if (total > MAX_RESPONSE_BYTES)
          throw new Error("Respons pencarian lokasi terlalu besar");
        data += text.decode(value, { stream: true });
      }
      data += text.decode();
    } catch (error) {
      await body.cancel().catch(() => {});
      throw error;
    } finally {
      body.releaseLock();
    }
    return { ok: true, json: async () => JSON.parse(data) };
  };
}

export const geoapifyAutocompleteTransport = createGeoapifyAutocompleteTransport();
