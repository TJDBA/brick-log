import { groupKey } from "./groups";
import type { CollectionMinifig, CollectionSet } from "./types";

export type FigOrigin = "owned-set" | "wishlist-set" | "loose";

export const ORIGIN_LABELS: Record<FigOrigin, string> = {
  "owned-set": "From owned sets",
  "wishlist-set": "From wishlist sets",
  loose: "Not from a set",
};

/** One set a minifigure comes with. */
export type FigSetSource = {
  setKey: string;
  setNumber: string;
  setName: string;
  theme: string;
  /** Figures you have from this set (per-set count x copies owned). */
  builtCount: number;
  unbuiltCount: number;
  wishCount: number;
};

/** One minifigure, however many sets it comes with. */
export type FigGroup = {
  key: string;
  figNumber: string;
  name: string;
  imageUrl: string;
  /** Series of a loose figure; empty for set figures. */
  series: string;
  /** Figures you have: loose copies plus copies in owned sets. */
  quantity: number;
  looseQty: number;
  loose: CollectionMinifig[];
  sets: FigSetSource[];
  /** Figures inside Built sets / inside Unbuilt (unopened) sets. */
  builtCount: number;
  unbuiltCount: number;
  /** Which kinds of source it has; owned-set and loose can both apply. */
  origins: FigOrigin[];
  /** Set themes and loose-figure series, for the theme filter. */
  themes: string[];
  /** When it was last added: the newest of its loose copies and its sets. */
  createdAt: string;
};

// One list for every minifigure. A figure that comes with several sets (or
// that you also hold loose) is one entry, not one per set.
export function buildFigGroups(sets: CollectionSet[], loose: CollectionMinifig[]): FigGroup[] {
  const groups = new Map<string, FigGroup>();

  function groupFor(figNumber: string, name: string, imageUrl: string): FigGroup {
    const key = `fig:${(figNumber || name).toLowerCase()}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        figNumber,
        name,
        imageUrl,
        series: "",
        quantity: 0,
        looseQty: 0,
        loose: [],
        sets: [],
        builtCount: 0,
        unbuiltCount: 0,
        origins: [],
        themes: [],
        createdAt: "",
      };
      groups.set(key, group);
    }
    if (!group.imageUrl && imageUrl) group.imageUrl = imageUrl;
    return group;
  }

  for (const fig of loose) {
    const group = groupFor(fig.figNumber, fig.name, fig.imageUrl);
    group.loose.push(fig);
    if (fig.createdAt > group.createdAt) group.createdAt = fig.createdAt;
    group.looseQty += fig.quantity;
    if (fig.series && !group.series) group.series = fig.series;
  }

  for (const set of sets) {
    if (set.status === "sold") continue;
    const setKey = groupKey(set.setNumber);
    for (const fig of set.minifigs) {
      const group = groupFor(fig.figNumber, fig.name, fig.imageUrl);
      let source = group.sets.find((item) => item.setKey === setKey);
      if (!source) {
        source = { setKey, setNumber: set.setNumber, setName: set.name, theme: set.theme, builtCount: 0, unbuiltCount: 0, wishCount: 0 };
        group.sets.push(source);
      }
      if (set.createdAt > group.createdAt) group.createdAt = set.createdAt;
      const count = fig.quantity * set.quantity;
      if (set.status === "built") source.builtCount += count;
      else if (set.status === "unbuilt") source.unbuiltCount += count;
      else source.wishCount += count;
    }
  }

  for (const group of groups.values()) {
    group.builtCount = group.sets.reduce((total, source) => total + source.builtCount, 0);
    group.unbuiltCount = group.sets.reduce((total, source) => total + source.unbuiltCount, 0);
    group.quantity = group.looseQty + group.builtCount + group.unbuiltCount;
    const owned = group.sets.filter((source) => source.builtCount + source.unbuiltCount > 0);
    if (owned.length > 0) group.origins.push("owned-set");
    if (group.looseQty > 0 || group.loose.length > 0) group.origins.push("loose");
    if (owned.length === 0 && group.sets.some((source) => source.wishCount > 0)) group.origins.push("wishlist-set");
    // Wishlist-only figures count what the wishlist set would bring.
    if (group.quantity === 0) group.quantity = group.sets.reduce((total, source) => total + source.wishCount, 0);
    const themes = new Set<string>();
    for (const source of group.sets) if (source.theme) themes.add(source.theme);
    if (group.series) themes.add(group.series);
    group.themes = [...themes];
    group.sets.sort((a, b) => b.builtCount + b.unbuiltCount - (a.builtCount + a.unbuiltCount) || a.setNumber.localeCompare(b.setNumber));
  }

  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function figSetLine(group: FigGroup): string {
  if (group.sets.length === 0) return "";
  const first = group.sets[0]!;
  return group.sets.length === 1 ? `#${first.setNumber} ${first.setName}` : `In ${group.sets.length} sets, including #${first.setNumber} ${first.setName}`;
}

export type FigPrices = { newUsd: number | null; usedUsd: number | null };

export type FigValue = {
  /** Figures priced as used: inside Built sets, plus loose figures marked used. */
  usedQty: number;
  /** Figures priced as new: inside Unbuilt sets, plus loose figures marked new. */
  newQty: number;
  usedPrice: number | null;
  newPrice: number | null;
  /** Worth of the used / new figures together; null when there is no price. */
  usedTotal: number | null;
  newTotal: number | null;
  /** True when a used figure had no used price and the new price stood in. */
  usedFallback: boolean;
  /** The price of one figure in its main context (used first), for sorting. */
  unit: number | null;
};

// Figures in Built sets and loose used figures are worth Brick Owl's used
// price; figures in Unbuilt (sealed) sets and loose new figures, the new price.
export function figValue(group: FigGroup, price: FigPrices | undefined): FigValue {
  const usedQty = group.builtCount + group.loose.filter((fig) => fig.condition === "used").reduce((total, fig) => total + fig.quantity, 0);
  const newQty = group.unbuiltCount + group.loose.filter((fig) => fig.condition === "new").reduce((total, fig) => total + fig.quantity, 0);
  const usedFallback = Boolean(price) && price!.usedUsd === null && price!.newUsd !== null;
  const usedPrice = price ? (price.usedUsd ?? price.newUsd) : null;
  const newPrice = price ? (price.newUsd ?? price.usedUsd) : null;
  return {
    usedQty,
    newQty,
    usedPrice,
    newPrice,
    usedTotal: usedQty > 0 && usedPrice !== null ? Math.round(usedQty * usedPrice * 100) / 100 : null,
    newTotal: newQty > 0 && newPrice !== null ? Math.round(newQty * newPrice * 100) / 100 : null,
    usedFallback,
    unit: usedQty > 0 ? usedPrice : newQty > 0 ? newPrice : (price?.newUsd ?? null),
  };
}
