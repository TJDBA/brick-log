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
  /** The row that new details and light kits are written to. */
  primary: CollectionSet;
  createdAt: string;
};

// "75192" and "75192-1" are the same set.
export function groupKey(setNumber: string): string {
  return setNumber.trim().replace(/-1$/, "");
}

const ORDER: Record<string, number> = { built: 0, unbuilt: 1, wishlist: 2, sold: 3 };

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
      primary,
      createdAt: rows.reduce((latest, row) => (row.createdAt > latest ? row.createdAt : latest), ""),
    });
  }
  return groups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
