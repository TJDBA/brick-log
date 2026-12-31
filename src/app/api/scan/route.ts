import { brickOwlConfigured, brickOwlLink, cachedRate, cachedSetPrices, setNumberFromItemNumber } from "@/lib/brickowl";
import { bricksetConfigured, cachedRetailPrice } from "@/lib/brickset";
import { lookupSet } from "@/lib/catalog";
import { listCollection } from "@/lib/collection";
import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { summarizeOwnership } from "@/lib/ownership";
import { resolveBarcode } from "@/lib/product-lookup";
import { bookletSetNumber, parseScanPayload } from "@/lib/scan-parse";
import { defaultStatusForScan, shouldPromptMoveToBuilt } from "@/lib/scan-workflow";
import { findOwnedCopies, findUnbuiltMatch } from "@/lib/sets";
import type { MarketInfo, ScanResolution } from "@/lib/types";
import { cleanText } from "@/lib/validate";

export const dynamic = "force-dynamic";

// Shopping mode: what the set sells for on Brick Owl, so a price tag can be judged.
async function withMarket(resolution: ScanResolution, wanted: boolean): Promise<ScanResolution> {
  if (!wanted || !resolution.setNumber) return resolution;
  const market: MarketInfo = { newUsd: null, usedUsd: null, retailUsd: null, owlLink: brickOwlLink(resolution.setNumber) };
  const owned = resolution.ownership.sets.find((set) => set.retailPrice !== null);
  market.retailUsd = owned?.retailPrice ?? null;
  const [owl, retail] = await Promise.allSettled([
    brickOwlConfigured() ? Promise.all([cachedSetPrices(resolution.setNumber), cachedRate()]) : Promise.resolve(null),
    market.retailUsd === null && bricksetConfigured() ? cachedRetailPrice(resolution.setNumber) : Promise.resolve(null),
  ]);
  if (owl.status === "fulfilled" && owl.value && owl.value[0] !== "not-found") {
    const [prices, rate] = owl.value;
    market.newUsd = prices.newGbp === null ? null : Math.round(prices.newGbp * rate * 100) / 100;
    market.usedUsd = prices.usedGbp === null ? null : Math.round(prices.usedGbp * rate * 100) / 100;
  }
  if (retail.status === "fulfilled" && typeof retail.value === "number") market.retailUsd = retail.value;
  resolution.market = market;
  return resolution;
}

// A number the catalog does not know may be a LEGO item number (6392343) from
// a promotional set. Ask Brick Owl which set it belongs to.
async function resolveItemNumber(resolution: ScanResolution): Promise<void> {
  if (resolution.lookup || !/^\d{6,7}$/.test(resolution.setNumber)) return;
  try {
    const real = await setNumberFromItemNumber(resolution.setNumber);
    const found = real ? await lookupSet(real) : null;
    if (found) {
      resolution.lookup = found;
      resolution.setNumber = found.setNumber;
    }
  } catch {
    // Keep the number as scanned; the caller asks for confirmation.
  }
}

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
    const body = (await readJson(request, 20_000)) as { text?: unknown; format?: unknown; setNumber?: unknown; prices?: unknown };
    const text = cleanText(body.text, 2000);
    const format = cleanText(body.format, 40);
    const confirmedSet = cleanText(body.setNumber, 32);
    if (!text && !confirmedSet) return error("Nothing was scanned");

    const wantsPrices = body.prices === true;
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
      await resolveItemNumber(resolution);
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
      return json(await withMarket(resolution, wantsPrices));
    }

    if (!resolution.setNumber) {
      resolution.needsSetNumber = true;
      resolution.message = "This code did not include a set number. Confirm the decoded text, then enter the set number.";
      return json(await withMarket(resolution, wantsPrices));
    }

    try {
      resolution.lookup = await lookupSet(resolution.setNumber);
    } catch {
      resolution.lookup = null;
    }
    if (resolution.lookup) resolution.setNumber = resolution.lookup.setNumber;
    await resolveItemNumber(resolution);

    // A booklet QR's set number is decoded from the URL, so ask the user to
    // confirm it when the catalog does not know it.
    if (!resolution.lookup && !confirmedSet && bookletSetNumber(parsed.raw)) {
      resolution.needsSetNumber = true;
      resolution.message = `This booklet points to set ${resolution.setNumber}, but the catalog has no match. Check the number on the booklet cover.`;
      return json(await withMarket(resolution, wantsPrices));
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
    return json(await withMarket(resolution, wantsPrices));
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not read that scan");
  }
}
