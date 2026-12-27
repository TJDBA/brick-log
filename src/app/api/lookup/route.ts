import { lookupSet } from "@/lib/catalog";
import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { cleanText } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limited = rateLimit(request, "lookup", 40, 60_000);
  if (limited) return limited;
  requireOwner(request);
  const setNumber = cleanText(new URL(request.url).searchParams.get("set") ?? "", 32);
  if (!setNumber) return error("Enter a set number to look up");
  try {
    const result = await lookupSet(setNumber);
    if (!result) return json({ found: false, result: null });
    return json({ found: true, result });
  } catch {
    return error("Lookup is unavailable right now. You can still enter the set by hand.", 503);
  }
}
