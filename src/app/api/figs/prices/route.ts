import { brickOwlConfigured } from "@/lib/brickowl";
import { figPrice, savedFigPrices } from "@/lib/figprices";
import { error, json, rateLimit, requireOwner } from "@/lib/http";

export const dynamic = "force-dynamic";

// No `fig`: every saved price (cheap, for lists). With `fig`: that figure's
// price, looked up and saved if it is not recent.
export async function GET(request: Request) {
  requireOwner(request);
  const fig = new URL(request.url).searchParams.get("fig")?.trim() ?? "";
  if (!fig) return json({ prices: await savedFigPrices(), configured: brickOwlConfigured() });
  const limited = rateLimit(request, "lookup", 120, 60_000);
  if (limited) return limited;
  try {
    return json({ price: await figPrice(fig), configured: brickOwlConfigured() });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not look up that price", 424);
  }
}
