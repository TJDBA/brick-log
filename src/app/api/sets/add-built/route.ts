import { attachCatalogMinifigs, getCollectionSet } from "@/lib/collection";
import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { createSet, findBuiltMatch, updateSet } from "@/lib/sets";
import { parseSetInput } from "@/lib/validate";

export const dynamic = "force-dynamic";

// Adds one Built copy: bumps the quantity of an existing Built row, or creates one.
export async function POST(request: Request) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  try {
    const body = (await readJson(request)) as Record<string, unknown>;
    const input = parseSetInput({ ...body, status: "built", quantity: 1 });
    const built = await findBuiltMatch(owner, input.setNumber);
    if (built) {
      const updated = await updateSet(owner, built.id, {
        quantity: built.quantity + 1,
        barcode: input.barcode || built.barcode,
      });
      return json({ set: updated ? await getCollectionSet(owner, updated.id) : built, created: false });
    }
    const created = await createSet(owner, input);
    return json({ set: await attachCatalogMinifigs(owner, created), created: true }, 201);
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not add built set");
  }
}
