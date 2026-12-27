import { attachCatalogMinifigs, listCollection } from "@/lib/collection";
import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { createSet } from "@/lib/sets";
import { parseSetInput } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const owner = requireOwner(request);
  return json({ sets: await listCollection(owner) });
}

export async function POST(request: Request) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  try {
    const input = parseSetInput(await readJson(request));
    const created = await createSet(owner, input);
    const withFigs = await attachCatalogMinifigs(owner, created);
    return json({ set: withFigs }, 201);
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not save set");
  }
}
