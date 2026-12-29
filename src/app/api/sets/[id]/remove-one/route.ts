import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { removeOneCopy } from "@/lib/sets";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const { id } = await context.params;
  if (!(await removeOneCopy(owner, id))) return error("Set not found", 404);
  return json({ ok: true });
}
