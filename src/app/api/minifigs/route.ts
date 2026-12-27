import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { createMinifig, listMinifigs } from "@/lib/minifigs";
import { parseMinifigInput } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return json({ minifigs: await listMinifigs(requireOwner(request)) });
}

export async function POST(request: Request) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  try {
    const created = await createMinifig(requireOwner(request), parseMinifigInput(await readJson(request)));
    return json({ minifig: created }, 201);
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not save minifigure");
  }
}
