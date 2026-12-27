import type { CollectionSet, OwnershipSummary } from "./types";

export function summarizeOwnership(sets: CollectionSet[]): OwnershipSummary {
  let built = 0;
  let unbuilt = 0;
  let wishlist = 0;
  for (const set of sets) {
    if (set.status === "built") built += set.quantity;
    else if (set.status === "unbuilt") unbuilt += set.quantity;
    else if (set.status === "wishlist") wishlist += set.quantity;
  }
  const owned = built + unbuilt > 0;
  const parts: string[] = [];
  if (built) parts.push(`${built} Built`);
  if (unbuilt) parts.push(`${unbuilt} Unbuilt`);
  if (!owned && wishlist) parts.push(`${wishlist} Wishlist`);
  return {
    owned,
    built,
    unbuilt,
    wishlist,
    label: owned || wishlist ? `ALREADY IN YOUR COLLECTION: ${parts.join(", ")}` : "",
    sets,
  };
}
