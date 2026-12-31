import type { CollectionSet } from "./types";

export type SetGroup = {
  key: string;
  setNumber: string;
  name: string;
  theme: string;
  year: number | null;
  pieces: number | null;
  imageUrl: string;
  rows: CollectionSet[];
  built: number;
  unbuilt: number;
  wishlist: number;
  sold: number;
  /** Built + Unbuilt copies. Wishlist and sold entries are not owned. */
  owned: number;
  lightKits: number;
  /** Sum over owned copies of quantity x estimated value; null if no value is set. */
  value: number | null;
  /** Lowest and highest value of one copy among owned copies (Built and Unbuilt can differ). */
  unitMin: number | null;
  unitMax: number | null;
  /** What you paid for one copy, before tax (same for every row of the set). */
  paid: number | null;
  /** Paid x copies owned. */
  paidTotal: number | null;
  /** First purchase date. */
  paidDate: string | null;
  /** Original retail price of one copy (same for every row of the set). */
  retail: number | null;
  /** Sum over owned copies of quantity x retail price. */
  retailTotal: number | null;
  /** The row that new details and light kits are written to. */
  primary: CollectionSet;
  createdAt: string;
};

// "75192" and "75192-1" are the same set.
export function groupKey(setNumber: string): string {
  return setNumber.trim().replace(/-1$/, "");
}

const ORDER: Record<string, number> = { built: 0, unbuilt: 1, wishlist: 2, sold: 3 };

function ownedValue(rows: CollectionSet[]): number | null {
  let total = 0;
  let any = false;
  for (const row of rows) {
    if ((row.status !== "built" && row.status !== "unbuilt") || row.estimatedValue === null) continue;
    total += row.estimatedValue * row.quantity;
    any = true;
  }
  return any ? Math.round(total * 100) / 100 : null;
}

function unitRange(rows: CollectionSet[]): { unitMin: number | null; unitMax: number | null } {
  const values = rows
    .filter((row) => (row.status === "built" || row.status === "unbuilt") && row.estimatedValue !== null)
    .map((row) => row.estimatedValue as number);
  return values.length ? { unitMin: Math.min(...values), unitMax: Math.max(...values) } : { unitMin: null, unitMax: null };
}

function ownedPaid(rows: CollectionSet[]): number | null {
  const paid = rows.find((row) => row.purchasePrice !== null)?.purchasePrice ?? null;
  if (paid === null) return null;
  const owned = rows.filter((row) => row.status === "built" || row.status === "unbuilt").reduce((total, row) => total + row.quantity, 0);
  return owned > 0 ? Math.round(paid * owned * 100) / 100 : null;
}

function ownedRetail(rows: CollectionSet[]): number | null {
  const retail = rows.find((row) => row.retailPrice !== null)?.retailPrice ?? null;
  if (retail === null) return null;
  const owned = rows.filter((row) => row.status === "built" || row.status === "unbuilt").reduce((total, row) => total + row.quantity, 0);
  return owned > 0 ? Math.round(retail * owned * 100) / 100 : null;
}

export function formatMoney(value: number): string {
  return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: value % 1 === 0 ? 0 : 2 });
}

export function groupSets(sets: CollectionSet[]): SetGroup[] {
  const byKey = new Map<string, CollectionSet[]>();
  for (const set of sets) {
    const key = groupKey(set.setNumber);
    const list = byKey.get(key);
    if (list) list.push(set);
    else byKey.set(key, [set]);
  }

  const groups: SetGroup[] = [];
  for (const [key, list] of byKey) {
    const rows = [...list].sort((a, b) => (ORDER[a.status] ?? 9) - (ORDER[b.status] ?? 9) || a.createdAt.localeCompare(b.createdAt));
    const primary = rows[0]!;
    const sum = (status: string) => rows.filter((row) => row.status === status).reduce((total, row) => total + row.quantity, 0);
    const built = sum("built");
    const unbuilt = sum("unbuilt");
    groups.push({
      key,
      setNumber: primary.setNumber,
      name: rows.find((row) => row.name.trim() && row.name !== row.setNumber)?.name ?? primary.name,
      theme: rows.find((row) => row.theme)?.theme ?? "",
      year: rows.find((row) => row.year !== null)?.year ?? null,
      pieces: rows.find((row) => row.pieces !== null)?.pieces ?? null,
      imageUrl: rows.find((row) => row.imageUrl)?.imageUrl ?? "",
      rows,
      built,
      unbuilt,
      wishlist: sum("wishlist"),
      sold: sum("sold"),
      owned: built + unbuilt,
      lightKits: rows.reduce((total, row) => total + row.lightKits, 0),
      value: ownedValue(rows),
      ...unitRange(rows),
      paid: rows.find((row) => row.purchasePrice !== null)?.purchasePrice ?? null,
      paidTotal: ownedPaid(rows),
      paidDate: rows.map((row) => row.purchaseDate).filter((date): date is string => Boolean(date)).sort()[0] ?? null,
      retail: rows.find((row) => row.retailPrice !== null)?.retailPrice ?? null,
      retailTotal: ownedRetail(rows),
      primary,
      createdAt: rows.reduce((latest, row) => (row.createdAt > latest ? row.createdAt : latest), ""),
    });
  }
  return groups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
