import { lookupSetMinifigs } from "./catalog";
import { attachMinifigsToSets, replaceSetMinifigs } from "./minifigs";
import { getSet, listSets } from "./sets";
import type { CollectionSet } from "./types";

export async function listCollection(owner: string): Promise<CollectionSet[]> {
  return attachMinifigsToSets(owner, await listSets(owner));
}

export async function getCollectionSet(owner: string, id: string): Promise<CollectionSet | null> {
  const set = await getSet(owner, id);
  if (!set) return null;
  const [withFigs] = await attachMinifigsToSets(owner, [set]);
  return withFigs ?? set;
}

export async function attachCatalogMinifigs(owner: string, set: CollectionSet): Promise<CollectionSet> {
  try {
    const figs = await lookupSetMinifigs(set.setNumber);
    if (figs.length > 0) {
      await replaceSetMinifigs(owner, set.id, figs);
    }
  } catch {
    // Catalog minifigs are optional; the set itself is already saved.
  }
  return (await getCollectionSet(owner, set.id)) ?? set;
}
