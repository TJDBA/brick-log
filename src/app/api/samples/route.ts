import { attachCatalogMinifigs, listCollection } from "@/lib/collection";
import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { createMinifig, listMinifigs } from "@/lib/minifigs";
import { createSet, deleteSamples, listSets } from "@/lib/sets";

export const dynamic = "force-dynamic";

const SAMPLES = [
  {
    setNumber: "75192",
    name: "Millennium Falcon",
    theme: "Star Wars",
    year: 2017,
    pieces: 7541,
    quantity: 1,
    status: "built" as const,
    imageUrl: "https://cdn.rebrickable.com/media/sets/75192-1/30881.jpg",
    barcode: "5702015869935",
    isSample: true,
  },
  {
    setNumber: "21318",
    name: "Tree House",
    theme: "Ideas",
    year: 2019,
    pieces: 3036,
    quantity: 1,
    status: "unbuilt" as const,
    imageUrl: "https://cdn.rebrickable.com/media/sets/21318-1/21817.jpg",
    isSample: true,
  },
  {
    setNumber: "10281",
    name: "Bonsai Tree",
    theme: "Botanicals",
    year: 2021,
    pieces: 878,
    quantity: 1,
    status: "unbuilt" as const,
    imageUrl: "https://cdn.rebrickable.com/media/sets/10281-1/148031.jpg",
    isSample: true,
  },
];

export async function POST(request: Request) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  try {
    const existing = await listSets(owner);
    if (existing.some((set) => set.isSample)) {
      return json({ sets: await listCollection(owner) });
    }
    for (const sample of SAMPLES) {
      const created = await createSet(owner, sample);
      await attachCatalogMinifigs(owner, created);
    }
    const figs = await listMinifigs(owner);
    if (!figs.some((fig) => fig.isSample)) {
      await createMinifig(owner, {
        name: "Sample Collectible Figure",
        series: "Collectible Minifigures",
        quantity: 1,
        status: "owned",
        isSample: true,
      });
    }
    return json({ sets: await listCollection(owner) }, 201);
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not load sample sets");
  }
}

export async function DELETE(request: Request) {
  const limited = rateLimit(request, "write", 80, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const removed = await deleteSamples(owner);
  return json({ removed, sets: await listCollection(owner) });
}
