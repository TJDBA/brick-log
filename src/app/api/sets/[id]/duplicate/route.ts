import { getCollectionSet } from "@/lib/collection";
import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { duplicateSet } from "@/lib/sets";
import { listSetMinifigs, replaceSetMinifigs } from "@/lib/minifigs";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const { id } = await context.params;
  try {
    const copy = await duplicateSet(owner, id);
    if (!copy) return error("Set not found", 404);
    const figs = await listSetMinifigs(owner, id);
    if (figs.length) await replaceSetMinifigs(owner, copy.id, figs);
    return json({ set: await getCollectionSet(owner, copy.id) }, 201);
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not duplicate set");
  }
}
