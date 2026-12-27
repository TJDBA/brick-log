import { lookupMinifig } from "@/lib/catalog";
import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { cleanText } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limited = rateLimit(request, "lookup", 40, 60_000);
  if (limited) return limited;
  requireOwner(request);
  const fig = cleanText(new URL(request.url).searchParams.get("fig") ?? "", 40);
  if (!fig) return error("Enter a minifigure ID");
  try {
    const result = await lookupMinifig(fig);
    if (!result) return json({ found: false, result: null });
    return json({ found: true, result });
  } catch {
    return error("Minifigure lookup is unavailable right now.", 503);
  }
}
