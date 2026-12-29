import { lookupMinifig, searchMinifigs } from "@/lib/catalog";
import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { cleanText } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limited = rateLimit(request, "lookup", 120, 60_000);
  if (limited) return limited;
  requireOwner(request);
  const params = new URL(request.url).searchParams;
  const query = cleanText(params.get("q") ?? "", 80);
  if (query) {
    try {
      return json({ results: await searchMinifigs(query) });
    } catch {
      return error("Minifigure search is unavailable right now.", 503);
    }
  }
  const fig = cleanText(params.get("fig") ?? "", 40);
  if (!fig) return error("Enter a minifigure ID");
  try {
    const result = await lookupMinifig(fig);
    if (!result) return json({ found: false, result: null });
    return json({ found: true, result });
  } catch {
    return error("Minifigure lookup is unavailable right now.", 503);
  }
}
