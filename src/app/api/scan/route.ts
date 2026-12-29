import { lookupSet } from "@/lib/catalog";
import { listCollection } from "@/lib/collection";
import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { summarizeOwnership } from "@/lib/ownership";
import { resolveBarcode } from "@/lib/product-lookup";
import { bookletSetNumber, parseScanPayload } from "@/lib/scan-parse";
import { defaultStatusForScan, shouldPromptMoveToBuilt } from "@/lib/scan-workflow";
import { findOwnedCopies, findUnbuiltMatch } from "@/lib/sets";
import type { ScanResolution } from "@/lib/types";
import { cleanText } from "@/lib/validate";

export const dynamic = "force-dynamic";

async function ownershipFor(owner: string, setNumber: string, barcode: string) {
  const copies = await findOwnedCopies(owner, setNumber, barcode);
  if (copies.length === 0) return summarizeOwnership([]);
  const all = await listCollection(owner);
  return summarizeOwnership(all.filter((set) => copies.some((copy) => copy.id === set.id)));
}

export async function POST(request: Request) {
  const limited = rateLimit(request, "lookup", 90, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);

  try {
    const body = (await readJson(request, 20_000)) as { text?: unknown; format?: unknown; setNumber?: unknown };
    const text = cleanText(body.text, 2000);
    const format = cleanText(body.format, 40);
    const confirmedSet = cleanText(body.setNumber, 32);
    if (!text && !confirmedSet) return error("Nothing was scanned");

    const parsed = parseScanPayload(text || confirmedSet, format);
    const resolution: ScanResolution = {
      kind: parsed.kind,
      raw: parsed.raw || confirmedSet,
      barcode: parsed.barcode,
      setNumber: confirmedSet || parsed.setNumber,
      needsSetNumber: false,
      message: "",
      lookup: null,
      existing: null,
      unbuiltMatch: null,
      defaultStatus: defaultStatusForScan(parsed.kind),
      promptMoveToBuilt: false,
      productTitle: "",
      ownership: summarizeOwnership([]),
    };

    if (parsed.kind === "barcode") {
      const product = await resolveBarcode(parsed.barcode, owner, { skipOnline: Boolean(confirmedSet) });
      resolution.barcode = product.barcode || parsed.barcode;
      resolution.productTitle = product.productTitle;
      resolution.setNumber = product.setNumber || confirmedSet;
      resolution.lookup = product.lookup;
      if (!resolution.lookup && resolution.setNumber) {
        try {
          resolution.lookup = await lookupSet(resolution.setNumber);
        } catch {
          resolution.lookup = null;
        }
        if (resolution.lookup) resolution.setNumber = resolution.lookup.setNumber;
      }
      resolution.needsSetNumber = !resolution.setNumber;
      resolution.defaultStatus = "unbuilt";
      resolution.ownership = await ownershipFor(owner, resolution.setNumber, resolution.barcode);
      resolution.existing = resolution.ownership.sets[0] ?? null;
      if (resolution.ownership.owned) {
        resolution.message = resolution.ownership.label;
      } else if (resolution.ownership.wishlist) {
        resolution.message = resolution.ownership.label;
      } else {
        resolution.message = product.message;
      }
      return json(resolution);
    }

    if (!resolution.setNumber) {
      resolution.needsSetNumber = true;
      resolution.message = "This code did not include a set number. Confirm the decoded text, then enter the set number.";
      return json(resolution);
    }

    try {
      resolution.lookup = await lookupSet(resolution.setNumber);
    } catch {
      resolution.lookup = null;
    }
    if (resolution.lookup) resolution.setNumber = resolution.lookup.setNumber;

    // A booklet QR's set number is decoded from the URL, so ask the user to
    // confirm it when the catalog does not know it.
    if (!resolution.lookup && !confirmedSet && bookletSetNumber(parsed.raw)) {
      resolution.needsSetNumber = true;
      resolution.message = `This booklet points to set ${resolution.setNumber}, but the catalog has no match. Check the number on the booklet cover.`;
      return json(resolution);
    }

    resolution.ownership = await ownershipFor(owner, resolution.setNumber, resolution.barcode);
    resolution.unbuiltMatch = await findUnbuiltMatch(owner, resolution.setNumber, resolution.barcode);
    resolution.promptMoveToBuilt = shouldPromptMoveToBuilt("qr", resolution.unbuiltMatch);
    resolution.defaultStatus = "built";
    if (resolution.promptMoveToBuilt && resolution.unbuiltMatch) {
      resolution.message = `You already have ${resolution.unbuiltMatch.name} (#${resolution.unbuiltMatch.setNumber}) marked Unbuilt. Move Unbuilt copy to Built, or add as a new Built set?`;
    } else if (resolution.lookup) {
      resolution.message = `Found ${resolution.lookup.setNumber} ${resolution.lookup.name}.`;
    } else {
      resolution.message = `Set ${resolution.setNumber} is ready to add as Built.`;
    }
    return json(resolution);
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not read that scan");
  }
}
