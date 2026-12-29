import { barcodeVariants, canonicalBarcode, digitsOnly } from "./barcode";
import { findSavedBarcode } from "./barcodes";
import { lookupSet } from "./catalog";
import { extractSetNumber, normalizeSetNumber } from "./scan-parse";
import type { LookupResult } from "./types";

type ProductHit = {
  title: string;
  setNumber: string;
};

const cache = globalThis as unknown as { barcodeHits?: Map<string, ProductHit | null> };

function hits(): Map<string, ProductHit | null> {
  cache.barcodeHits ??= new Map();
  return cache.barcodeHits;
}

function setNumberFromProduct(title: string, model: string): string {
  const modelDigits = digitsOnly(model);
  if (/^\d{3,7}$/.test(model.trim()) || /^\d{3,7}$/.test(modelDigits)) {
    return normalizeSetNumber(model.trim() || modelDigits);
  }
  return extractSetNumber(title) || extractSetNumber(`LEGO ${title}`);
}

async function lookupUpcItemDb(barcode: string): Promise<ProductHit | null> {
  const url = `https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(barcode)}`;
  const response = await fetch(url, {
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (!response.ok) return null;
  const data = (await response.json()) as {
    code?: string;
    items?: Array<{ title?: string; model?: string; brand?: string }>;
  };
  if (data.code && data.code !== "OK") return null;
  const item = data.items?.[0];
  if (!item) return null;
  const title = (item.title ?? "").trim();
  const setNumber = setNumberFromProduct(title, item.model ?? "");
  if (!title && !setNumber) return null;
  return { title, setNumber };
}

async function lookupUpcItemDbPage(barcode: string): Promise<ProductHit | null> {
  for (const path of ["upc", "ean"]) {
    const response = await fetch(`https://www.upcitemdb.com/${path}/${encodeURIComponent(barcode)}`, {
      headers: {
        accept: "text/html",
        "user-agent": "Mozilla/5.0 (compatible; BrickLog/1.0)",
      },
      cache: "no-store",
    });
    if (!response.ok) continue;
    const html = await response.text();
    const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
    const rawTitle = titleMatch?.[1]?.replace(/\s+\|\s+upcitemdb\.com$/i, "").trim() ?? "";
    if (!rawTitle.includes(barcode)) continue;
    const title = rawTitle.replace(/^(?:EAN|UPC)\s+\d+\s+-\s+/i, "").trim();
    if (!title || /not found|invalid|upc lookup/i.test(title)) continue;
    return { title, setNumber: setNumberFromProduct(title, "") };
  }
  return null;
}

export async function resolveBarcode(
  raw: string,
  owner = "household",
  options: { skipOnline?: boolean } = {},
): Promise<{
  barcode: string;
  productTitle: string;
  setNumber: string;
  lookup: LookupResult | null;
  message: string;
}> {
  const barcode = canonicalBarcode(raw);
  if (!barcode) {
    return { barcode: "", productTitle: "", setNumber: "", lookup: null, message: "That barcode could not be read." };
  }

  // 1. A barcode already saved on one of your sets needs no online lookup.
  const saved = await findSavedBarcode(owner, barcode).catch(() => null);
  const cached = hits().get(barcode);
  let hit: ProductHit | null = saved ? { title: saved.title, setNumber: saved.setNumber } : (cached ?? null);
  if (!saved && !cached && !options.skipOnline) {
    for (const variant of barcodeVariants(barcode)) {
      try {
        hit = (await lookupUpcItemDb(variant)) ?? (await lookupUpcItemDbPage(variant));
      } catch {
        hit = null;
      }
      if (hit) break;
    }
    if (hit) hits().set(barcode, hit);
  }

  const setNumber = hit?.setNumber ?? "";
  let lookup: LookupResult | null = null;
  if (setNumber) {
    try {
      lookup = await lookupSet(setNumber);
    } catch {
      lookup = null;
    }
  }

  let message = "";
  if (lookup) {
    message = `Found ${lookup.setNumber} ${lookup.name}.`;
  } else if (setNumber) {
    message = `Barcode matched set ${setNumber}. Confirm the details below.`;
  } else if (hit?.title) {
    message = `Found “${hit.title}”. Enter the set number to finish.`;
  } else {
    message = "Barcode saved. Enter the set number once and future scans will match this set.";
  }

  return {
    barcode,
    productTitle: hit?.title ?? "",
    setNumber: lookup?.setNumber ?? setNumber,
    lookup,
    message,
  };
}
