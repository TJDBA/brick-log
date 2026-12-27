import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { deleteMinifig, getMinifig, updateMinifig } from "@/lib/minifigs";
import { parseMinifigInput } from "@/lib/validate";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const { id } = await context.params;
  try {
    const updated = await updateMinifig(requireOwner(request), id, parseMinifigInput(await readJson(request), true));
    if (!updated) return error("Minifigure not found", 404);
    return json({ minifig: updated });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not update minifigure");
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const { id } = await context.params;
  const deleted = await deleteMinifig(requireOwner(request), id);
  if (!deleted) return error("Minifigure not found", 404);
  return json({ ok: true });
}

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const minifig = await getMinifig(requireOwner(request), id);
  if (!minifig) return error("Minifigure not found", 404);
  return json({ minifig });
}
