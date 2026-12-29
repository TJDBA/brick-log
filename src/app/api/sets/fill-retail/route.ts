import { BricksetLimitError, bricksetConfigured, lookupRetailPrice } from "@/lib/brickset";
import { groupKey } from "@/lib/groups";
import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { listSets, updateSet } from "@/lib/sets";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_PER_RUN = 80;

// Fills the original US retail price from Brickset. Typed prices are never
// overwritten. Brickset limits how many lookups a free key can make a day, so
// each run does at most MAX_PER_RUN sets; run it again to continue.
export async function POST(request: Request) {
  const limited = rateLimit(request, "fill-retail", 4, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  if (!bricksetConfigured()) return error("No Brickset key is set on the server yet.", 400);

  try {
    const rows = await listSets(owner);
    const byKey = new Map<string, typeof rows>();
    for (const row of rows) {
      const key = groupKey(row.setNumber);
      byKey.set(key, [...(byKey.get(key) ?? []), row]);
    }
    const todo = [...byKey.entries()].filter(([, list]) => list.some((row) => row.retailSource !== "manual" && row.retailPrice === null));

    let updatedSets = 0;
    let looked = 0;
    const notFound: string[] = [];
    const noPrice: string[] = [];
    let stoppedByLimit = false;

    for (const [key, list] of todo) {
      if (looked >= MAX_PER_RUN) break;
      looked += 1;
      let price: number | null | "not-found";
      try {
        price = await lookupRetailPrice(key);
      } catch (err) {
        if (err instanceof BricksetLimitError) {
          stoppedByLimit = true;
          looked -= 1;
          break;
        }
        throw err;
      }
      if (price === "not-found") {
        notFound.push(key);
        continue;
      }
      if (price === null) {
        noPrice.push(key);
        continue;
      }
      for (const row of list) {
        if (row.retailSource === "manual") continue;
        await updateSet(owner, row.id, { retailPrice: price, retailSource: "brickset" });
      }
      updatedSets += 1;
    }

    return json({
      looked,
      updatedSets,
      remaining: Math.max(0, todo.length - looked),
      stoppedByLimit,
      notFound,
      noPrice,
    });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not look up retail prices", 424);
  }
}
