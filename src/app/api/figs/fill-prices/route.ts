import { brickOwlConfigured } from "@/lib/brickowl";
import { figPrice, staleFigNumbers } from "@/lib/figprices";
import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { listMinifigs, listSetMinifigs } from "@/lib/minifigs";
import { listSets } from "@/lib/sets";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_PER_RUN = 300;

// Looks up Brick Owl prices for every minifigure in the collection that has
// no recent price. Run it again if more than MAX_PER_RUN figures are left.
export async function POST(request: Request) {
  const limited = rateLimit(request, "fill-fig-prices", 4, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  if (!brickOwlConfigured()) return error("No Brick Owl key is set on the server yet.", 400);

  try {
    const ids = new Set<string>();
    for (const fig of await listMinifigs(owner)) if (fig.figNumber) ids.add(fig.figNumber.toLowerCase());
    for (const set of await listSets(owner)) {
      for (const fig of await listSetMinifigs(owner, set.id)) if (fig.figNumber) ids.add(fig.figNumber.toLowerCase());
    }
    const todo = (await staleFigNumbers([...ids])).slice(0, MAX_PER_RUN);
    const remaining = Math.max(0, (await staleFigNumbers([...ids])).length - todo.length);

    let priced = 0;
    let unpriced = 0;
    let next = 0;
    async function worker() {
      while (next < todo.length) {
        const fig = todo[next++]!;
        (await figPrice(fig)) ? (priced += 1) : (unpriced += 1);
      }
    }
    await Promise.all([worker(), worker(), worker()]);
    return json({ looked: todo.length, priced, unpriced, remaining });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not look up minifigure prices", 424);
  }
}
