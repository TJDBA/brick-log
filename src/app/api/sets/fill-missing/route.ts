import { setNumberFromItemNumber } from "@/lib/brickowl";
import { findSetNumberInText, lookupSet, matchSetByTitle } from "@/lib/catalog";
import { listCollection } from "@/lib/collection";
import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { replaceSetMinifigs } from "@/lib/minifigs";
import { updateSet } from "@/lib/sets";
import type { SetInput } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// A set saved under a retailer item number (6380186) has no catalog entry.
// If its name holds the real set number (or is the set's catalog name), the
// set is renumbered and its name replaced by the catalog name.
// Fills only EMPTY fields (theme, year, pieces, picture, minifigures, and a
// name that is just the set number) from the online catalog. It never
// overwrites a value you typed or edited.
export async function POST(request: Request) {
  const limited = rateLimit(request, "fill-missing", 6, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);

  const sets = await listCollection(owner);
  const updated: string[] = [];
  const notFound: string[] = [];
  const renumbered: string[] = [];
  const failed: string[] = [];

  for (const set of sets) {
    const needsName = !set.name.trim() || set.name.trim() === set.setNumber;
    const needs =
      needsName || !set.theme || set.year === null || set.pieces === null || !set.imageUrl || set.minifigs.length === 0;
    if (!needs) continue;

    let found: Awaited<ReturnType<typeof lookupSet>> = null;
    try {
      found = await lookupSet(set.setNumber);
    } catch {
      if (failed.length === 0 && updated.length === 0 && notFound.length === 0) {
        return error("The catalog is unavailable right now. Try again in a minute.", 503);
      }
      failed.push(set.setNumber);
      continue;
    }
    let renamed = false;
    if (!found) {
      const real =
        (await findSetNumberInText(set.name)) ||
        (await matchSetByTitle(set.name)) ||
        (await setNumberFromItemNumber(set.setNumber).catch(() => ""));
      found = real && real !== set.setNumber ? await lookupSet(real) : null;
      if (found) {
        await updateSet(owner, set.id, { setNumber: found.setNumber, name: found.name });
        renumbered.push(`${set.setNumber} → ${found.setNumber}`);
        renamed = true;
      }
    }
    if (!found) {
      notFound.push(set.setNumber);
      continue;
    }

    const patch: Partial<SetInput> = {};
    if (needsName && found.name) patch.name = found.name;
    if (!set.theme && found.theme) patch.theme = found.theme;
    if (set.year === null && found.year !== null) patch.year = found.year;
    if (set.pieces === null && found.pieces !== null) patch.pieces = found.pieces;
    if (!set.imageUrl && found.imageUrl) patch.imageUrl = found.imageUrl;

    let changed = renamed || Object.keys(patch).length > 0;
    if (changed) await updateSet(owner, set.id, patch);
    if (set.minifigs.length === 0 && found.minifigs.length > 0) {
      await replaceSetMinifigs(owner, set.id, found.minifigs);
      changed = true;
    }
    if (changed) updated.push(set.setNumber);
  }

  return json({ checked: sets.length, updated: updated.length, renumbered, notFound, failed });
}
