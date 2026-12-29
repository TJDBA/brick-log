import { lookupSet } from "@/lib/catalog";
import { listCollection } from "@/lib/collection";
import { error, json, rateLimit, requireOwner } from "@/lib/http";
import { summarizeOwnership } from "@/lib/ownership";
import { resolveBarcode } from "@/lib/product-lookup";
import { looksLikeRetailBarcode } from "@/lib/barcode";
import { findOwnedCopies } from "@/lib/sets";
import { cleanText } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limited = rateLimit(request, "lookup", 40, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  const query = cleanText(new URL(request.url).searchParams.get("q") ?? "", 64);
  if (!query) return error("Enter a set number or barcode");

  let setNumber = query;
  let barcode = "";
  let lookup = null;

  if (looksLikeRetailBarcode(query)) {
    barcode = query;
    const product = await resolveBarcode(query, owner);
    setNumber = product.setNumber;
    lookup = product.lookup;
    barcode = product.barcode || query;
  } else {
    try {
      lookup = await lookupSet(query);
      if (lookup) setNumber = lookup.setNumber;
    } catch {
      lookup = null;
    }
  }

  const copies = await findOwnedCopies(owner, setNumber, barcode);
  const withFigs = copies.length ? await listCollection(owner).then((all) => all.filter((set) => copies.some((copy) => copy.id === set.id))) : [];
  return json({
    query,
    setNumber,
    barcode,
    lookup,
    ownership: summarizeOwnership(withFigs),
  });
}
