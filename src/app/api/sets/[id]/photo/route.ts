import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { clearPhoto, getSet, readPhoto, savePhoto } from "@/lib/sets";
import { parsePhotoDataUrl } from "@/lib/validate";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const owner = requireOwner(request);
  const { id } = await context.params;
  const photo = await readPhoto(owner, id);
  if (!photo) return error("Photo not found", 404);
  return new Response(new Uint8Array(photo.bytes), {
    headers: {
      "content-type": photo.mime,
      "cache-control": "private, no-store",
    },
  });
}

export async function POST(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const { id } = await context.params;
  if (!(await getSet(owner, id))) return error("Set not found", 404);
  try {
    const body = (await readJson(request, 2_200_000)) as { photo?: unknown };
    const photo = parsePhotoDataUrl(body.photo);
    await savePhoto(owner, id, photo.mime, photo.bytes);
    return json({ ok: true });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not save photo");
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const { id } = await context.params;
  const cleared = await clearPhoto(owner, id);
  if (!cleared) return error("Set not found", 404);
  return json({ ok: true });
}
