import type { FigGroup } from "./figs";
import type { SetGroup } from "./groups";

// One dropdown holds both the field and the direction, e.g. "Name (A to Z)".
export const SET_SORTS = [
  { value: "added-desc", label: "Recently added" },
  { value: "added-asc", label: "Oldest added" },
  { value: "name-asc", label: "Name (A to Z)" },
  { value: "name-desc", label: "Name (Z to A)" },
  { value: "number-asc", label: "Set number (low to high)" },
  { value: "number-desc", label: "Set number (high to low)" },
  { value: "theme-asc", label: "Theme (A to Z)" },
  { value: "theme-desc", label: "Theme (Z to A)" },
  { value: "year-desc", label: "Year (newest first)" },
  { value: "year-asc", label: "Year (oldest first)" },
  { value: "pieces-desc", label: "Pieces (most first)" },
  { value: "pieces-asc", label: "Pieces (fewest first)" },
  { value: "value-desc", label: "Value each (high to low)" },
  { value: "value-asc", label: "Value each (low to high)" },
  { value: "total-desc", label: "Total value (high to low)" },
  { value: "total-asc", label: "Total value (low to high)" },
  { value: "owned-desc", label: "Copies owned (most first)" },
  { value: "owned-asc", label: "Copies owned (fewest first)" },
] as const;

export const FIG_SORTS = [
  { value: "added-desc", label: "Recently added" },
  { value: "added-asc", label: "Oldest added" },
  { value: "name-asc", label: "Name (A to Z)" },
  { value: "name-desc", label: "Name (Z to A)" },
  { value: "price-desc", label: "Price (high to low)" },
  { value: "price-asc", label: "Price (low to high)" },
  { value: "qty-desc", label: "Owned (most first)" },
  { value: "qty-asc", label: "Owned (fewest first)" },
  { value: "sets-desc", label: "In most sets first" },
  { value: "sets-asc", label: "In fewest sets first" },
  { value: "theme-asc", label: "Theme (A to Z)" },
  { value: "theme-desc", label: "Theme (Z to A)" },
  { value: "id-asc", label: "Figure ID (low to high)" },
  { value: "id-desc", label: "Figure ID (high to low)" },
] as const;

export type SetSort = (typeof SET_SORTS)[number]["value"];
export type FigSort = (typeof FIG_SORTS)[number]["value"];

type Direction = 1 | -1;

function split(value: string): [string, Direction] {
  const [field, dir] = value.split("-");
  return [field ?? "", dir === "desc" ? -1 : 1];
}

// Items with no value (no year, no price) always sort last, in either direction.
function compareNumber(a: number | null, b: number | null, dir: Direction): number {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a - b) * dir;
}

function compareText(a: string, b: string, dir: Direction): number {
  if (!a && !b) return 0;
  if (!a) return 1;
  if (!b) return -1;
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }) * dir;
}

export function sortSetGroups(groups: SetGroup[], sort: SetSort): SetGroup[] {
  const [field, dir] = split(sort);
  const unit = (group: SetGroup) => group.unitMax;
  const byName = (a: SetGroup, b: SetGroup) => compareText(a.name, b.name, 1);
  return [...groups].sort((a, b) => {
    let result = 0;
    switch (field) {
      case "added":
        result = a.createdAt.localeCompare(b.createdAt) * dir;
        break;
      case "name":
        result = compareText(a.name, b.name, dir);
        break;
      case "number":
        result = compareText(a.key, b.key, dir);
        break;
      case "theme":
        result = compareText(a.theme, b.theme, dir);
        break;
      case "year":
        result = compareNumber(a.year, b.year, dir);
        break;
      case "pieces":
        result = compareNumber(a.pieces, b.pieces, dir);
        break;
      case "value":
        result = compareNumber(unit(a), unit(b), dir);
        break;
      case "total":
        result = compareNumber(a.value, b.value, dir);
        break;
      case "owned":
        result = (a.owned - b.owned) * dir;
        break;
    }
    return result || byName(a, b);
  });
}

export function sortFigGroups(groups: FigGroup[], sort: FigSort, price: (group: FigGroup) => number | null): FigGroup[] {
  const [field, dir] = split(sort);
  return [...groups].sort((a, b) => {
    let result = 0;
    switch (field) {
      case "added":
        result = a.createdAt.localeCompare(b.createdAt) * dir;
        break;
      case "id":
        result = compareText(a.figNumber, b.figNumber, dir);
        break;
      case "name":
        result = compareText(a.name, b.name, dir);
        break;
      case "price":
        result = compareNumber(price(a), price(b), dir);
        break;
      case "qty":
        result = (a.quantity - b.quantity) * dir;
        break;
      case "sets":
        result = (a.sets.length - b.sets.length) * dir;
        break;
      case "theme":
        result = compareText(a.themes[0] ?? "", b.themes[0] ?? "", dir);
        break;
    }
    return result || compareText(a.name, b.name, 1);
  });
}
