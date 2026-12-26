import { DomainError } from "./domain.mjs";

const maxJsonBytes = 64 * 1024;

export function assertSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return;

  let originHost;
  try {
    const parsed = new URL(origin);
    if (!["http:", "https:"].includes(parsed.protocol)) throw Error();
    originHost = parsed.host.toLowerCase();
  } catch {
    throw new DomainError("Asal permintaan tidak diizinkan", 403);
  }

  const requestHost = request.headers.get("host")?.trim().toLowerCase();
  if (!requestHost || originHost !== requestHost)
    throw new DomainError("Asal permintaan tidak diizinkan", 403);
}

export async function readJsonBody(request) {
  const type = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();
  if (type !== "application/json")
    throw new DomainError("Content-Type harus application/json", 415);
  if (Number(request.headers.get("content-length") || 0) > maxJsonBytes)
    throw new DomainError("Permintaan terlalu besar", 413);
  const chunks = [];
  let size = 0;
  if (!request.body) throw new DomainError("JSON tidak valid");
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > maxJsonBytes)
      throw new DomainError("Permintaan terlalu besar", 413);
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks, size).toString("utf8"));
  } catch {
    throw new DomainError("JSON tidak valid");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new DomainError("JSON harus berupa objek");
  return value;
}


// Accept only bounded multipart data. Image validation and re-encoding happen
// separately before completion; no client-supplied media URL is trusted.
export async function readProofMultipart(request) {
  const limit = 9 * 1024 * 1024;
  const type = request.headers.get("content-type") || "";
  if (!type.toLowerCase().startsWith("multipart/form-data;"))
    throw new DomainError("Format unggahan tidak valid", 415);
  if (Number(request.headers.get("content-length") || 0) > limit)
    throw new DomainError("Gambar terlalu besar", 413);
  if (!request.body) throw new DomainError("Format unggahan tidak valid");
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body) {
    size += chunk.byteLength;
    if (size > limit) throw new DomainError("Gambar terlalu besar", 413);
    chunks.push(chunk);
  }
  const bounded = new Request(request.url, {
    method: "POST", headers: {"content-type": type},
    body: Buffer.concat(chunks, size),
  });
  try { return await bounded.formData(); }
  catch { throw new DomainError("Format unggahan tidak valid"); }
}
