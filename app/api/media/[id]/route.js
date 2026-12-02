import { readImage } from "../../../../lib/media.mjs";
import { DomainError } from "../../../../lib/domain.mjs";
import { currentUser } from "../../../../lib/auth.mjs";
export const runtime = "nodejs";
export async function GET(_request, { params }) {
  try {
    const { id } = await params;
    const image = await readImage(id, {
      resolveUser: () => currentUser(_request),
    });
    return new Response(image.bytes, {
      headers: {
        "Content-Type": image.mimeType,
        "Content-Length": String(image.bytes.length),
        "Cache-Control": image.public
          ? "public, max-age=31536000, immutable"
          : "private, no-store",
        ...(image.public ? {} : { Vary: "Cookie" }),
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    if (e instanceof DomainError)
      return Response.json(
        { error: e.message },
        { status: e.status, headers: { "Cache-Control": "no-store" } },
      );
    console.error("Media error", e);
    return Response.json(
      { error: "Gagal memuat gambar" },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
