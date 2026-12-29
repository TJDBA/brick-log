import { groupKey } from "./groups";
import type { CollectionMinifig, CollectionSet } from "./types";

export type FigOrigin = "owned-set" | "wishlist-set" | "loose";

export type FigEntry = {
  key: string;
  origin: FigOrigin;
  figNumber: string;
  name: string;
  imageUrl: string;
  series: string;
  /** Figures you have (or, for wishlist sets, would get). */
  quantity: number;
  /** Loose figures only: the saved record, for editing. */
  loose?: CollectionMinifig;
  /** Set-derived figures only: the set they come from. */
  setKey?: string;
  setNumber?: string;
  setName?: string;
  /** Text such as "1 Built · 2 Unbuilt". */
  detail: string;
};

export const ORIGIN_LABELS: Record<FigOrigin, string> = {
  "owned-set": "From owned set",
  "wishlist-set": "From wishlist set",
  loose: "Not from a set",
};

// Every minifigure in the collection in one list: the loose ones you added by
// hand, plus the ones that come with your sets (and wishlist sets, marked as
// not owned). A set owned twice counts its figures twice.
export function buildFigEntries(sets: CollectionSet[], loose: CollectionMinifig[]): FigEntry[] {
  const entries: FigEntry[] = loose.map((fig) => ({
    key: `loose:${fig.id}`,
    origin: "loose",
    figNumber: fig.figNumber,
    name: fig.name,
    imageUrl: fig.imageUrl,
    series: fig.series,
    quantity: fig.quantity,
    loose: fig,
    detail: "",
  }));

  type Acc = { entry: FigEntry; built: number; unbuilt: number; wish: number };
  const bySetFig = new Map<string, Acc>();
  for (const set of sets) {
    if (set.status === "sold") continue;
    const setKey = groupKey(set.setNumber);
    for (const fig of set.minifigs) {
      const id = `${setKey}|${(fig.figNumber || fig.name).toLowerCase()}`;
      let acc = bySetFig.get(id);
      if (!acc) {
        acc = {
          entry: {
            key: `set:${id}`,
            origin: "wishlist-set",
            figNumber: fig.figNumber,
            name: fig.name,
            imageUrl: fig.imageUrl,
            series: "",
            quantity: 0,
            setKey,
            setNumber: set.setNumber,
            setName: set.name,
            detail: "",
          },
          built: 0,
          unbuilt: 0,
          wish: 0,
        };
        bySetFig.set(id, acc);
      }
      const count = fig.quantity * set.quantity;
      if (set.status === "built") acc.built += count;
      else if (set.status === "unbuilt") acc.unbuilt += count;
      else acc.wish += count;
    }
  }

  for (const acc of bySetFig.values()) {
    const owned = acc.built + acc.unbuilt;
    const parts: string[] = [];
    if (acc.built) parts.push(`${acc.built} in built sets`);
    if (acc.unbuilt) parts.push(`${acc.unbuilt} in unbuilt sets`);
    acc.entry.origin = owned > 0 ? "owned-set" : "wishlist-set";
    acc.entry.quantity = owned > 0 ? owned : acc.wish;
    acc.entry.detail = owned > 0 ? parts.join(" · ") : "On your wishlist";
    entries.push(acc.entry);
  }

  return entries.sort((a, b) => a.name.localeCompare(b.name));
}
