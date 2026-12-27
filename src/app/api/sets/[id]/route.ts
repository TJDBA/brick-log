import { getCollectionSet } from "@/lib/collection";
import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { deleteSet, updateSet } from "@/lib/sets";
import { parseSetInput } from "@/lib/validate";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  const owner = requireOwner(request);
  const { id } = await context.params;
  const set = await getCollectionSet(owner, id);
  if (!set) return error("Set not found", 404);
  return json({ set });
}

export async function PATCH(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const { id } = await context.params;
  try {
    const input = parseSetInput(await readJson(request), true);
    const updated = await updateSet(owner, id, input);
    if (!updated) return error("Set not found", 404);
    return json({ set: await getCollectionSet(owner, id) });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not update set");
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const { id } = await context.params;
  const deleted = await deleteSet(owner, id);
  if (!deleted) return error("Set not found", 404);
  return json({ ok: true });
}
