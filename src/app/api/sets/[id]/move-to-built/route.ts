import { getCollectionSet } from "@/lib/collection";
import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { moveUnbuiltToBuilt } from "@/lib/sets";
import { listSetMinifigs, replaceSetMinifigs } from "@/lib/minifigs";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const { id } = await context.params;
  const before = await listSetMinifigs(owner, id);
  const moved = await moveUnbuiltToBuilt(owner, id);
  if (!moved) return error("No unbuilt set found to move", 404);
  if (moved.id !== id && before.length > 0) {
    await replaceSetMinifigs(owner, moved.id, before);
  }
  return json({ set: await getCollectionSet(owner, moved.id) });
}
