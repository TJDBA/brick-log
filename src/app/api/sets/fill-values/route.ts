import { brickOwlConfigured, gbpToUsd, lookupSetPrices, type SetPrices } from "@/lib/brickowl";
import { groupKey } from "@/lib/groups";
import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { listSets, updateSet } from "@/lib/sets";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Sets estimated values from Brick Owl: sealed-new price for Unbuilt copies,
// used price for Built copies. Typed values are never overwritten; values that
// came from Brick Owl are only replaced when `refresh` is true.
export async function POST(request: Request) {
  const limited = rateLimit(request, "fill-values", 4, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  if (!brickOwlConfigured()) {
    return error("No Brick Owl key is set on the server yet.", 400);
  }

  let refresh = false;
  try {
    refresh = ((await readJson(request, 1_000)) as { refresh?: unknown }).refresh === true;
  } catch {
    // An empty body means no refresh.
  }

  try {
    const rate = await gbpToUsd();
    const rows = (await listSets(owner)).filter((set) => set.status === "built" || set.status === "unbuilt");
    const todo = rows.filter((row) => row.valueSource !== "manual" && (row.estimatedValue === null || (refresh && row.valueSource === "brickowl")));
    const skippedManual = rows.filter((row) => row.valueSource === "manual").length;

    const prices = new Map<string, SetPrices | "not-found">();
    const keys = [...new Set(todo.map((row) => groupKey(row.setNumber)))];
    let next = 0;
    async function worker() {
      while (next < keys.length) {
        const key = keys[next++]!;
        prices.set(key, await lookupSetPrices(key));
      }
    }
    await Promise.all([worker(), worker(), worker()]);

    let updated = 0;
    const notFound = new Set<string>();
    const noPrice = new Set<string>();
    for (const row of todo) {
      const key = groupKey(row.setNumber);
      const found = prices.get(key);
      if (!found || found === "not-found") {
        notFound.add(key);
        continue;
      }
      // Built sets are worth the used price; fall back to the new price when there is no used data.
      const gbp = row.status === "unbuilt" ? found.newGbp : (found.usedGbp ?? found.newGbp);
      if (gbp === null) {
        noPrice.add(key);
        continue;
      }
      const usd = Math.round(gbp * rate * 100) / 100;
      await updateSet(owner, row.id, { estimatedValue: usd, valueSource: "brickowl" });
      updated += 1;
    }

    return json({
      checked: todo.length,
      updated,
      skippedManual,
      notFound: [...notFound],
      noPrice: [...noPrice],
      rate,
    });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not look up values", 424);
  }
}
