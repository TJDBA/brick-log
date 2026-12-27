import { getCollectionSet } from "@/lib/collection";
import { lookupMinifig } from "@/lib/catalog";
import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { addSetMinifig, removeSetMinifig } from "@/lib/minifigs";
import { cleanOptionalInt, cleanText } from "@/lib/validate";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const { id } = await context.params;
  if (!(await getCollectionSet(owner, id))) return error("Set not found", 404);
  try {
    const body = (await readJson(request)) as Record<string, unknown>;
    let name = cleanText(body.name, 160);
    let figNumber = cleanText(body.figNumber, 40);
    let imageUrl = "";
    if (figNumber) {
      try {
        const found = await lookupMinifig(figNumber);
        if (found) {
          figNumber = found.figNumber;
          name = name || found.name;
          imageUrl = found.imageUrl;
        }
      } catch {
        // Manual entry still works if catalog lookup fails.
      }
    }
    if (!name) return error("Minifigure name is required");
    await addSetMinifig(owner, id, {
      figNumber,
      name,
      quantity: cleanOptionalInt(body.quantity, 1, 99) ?? 1,
      imageUrl,
    });
    return json({ set: await getCollectionSet(owner, id) }, 201);
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not add minifigure");
  }
}

export async function DELETE(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const { id } = await context.params;
  const figId = cleanText(new URL(request.url).searchParams.get("figId") ?? "", 80);
  if (!figId) return error("Missing minifigure");
  const removed = await removeSetMinifig(owner, id, figId);
  if (!removed) return error("Minifigure not found", 404);
  return json({ set: await getCollectionSet(owner, id) });
}
