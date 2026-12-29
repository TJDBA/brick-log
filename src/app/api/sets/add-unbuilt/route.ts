import { attachCatalogMinifigs, getCollectionSet } from "@/lib/collection";
import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { createSet, findOwnedCopies, updateSet } from "@/lib/sets";
import { parseSetInput } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  try {
    const body = (await readJson(request)) as Record<string, unknown>;
    const input = parseSetInput({ ...body, status: "unbuilt", quantity: 1 });
    const copies = await findOwnedCopies(owner, input.setNumber, input.barcode ?? "");
    const unbuilt = copies.find((set) => set.status === "unbuilt");
    if (unbuilt) {
      const updated = await updateSet(owner, unbuilt.id, {
        quantity: unbuilt.quantity + 1,
        barcode: input.barcode || unbuilt.barcode,
      });
      return json({ set: updated ? await getCollectionSet(owner, updated.id) : unbuilt, created: false });
    }
    const created = await createSet(owner, input);
    return json({ set: await attachCatalogMinifigs(owner, created), created: true }, 201);
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not add unbuilt set");
  }
}
