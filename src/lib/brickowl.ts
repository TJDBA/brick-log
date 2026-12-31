// Prices from Brick Owl (https://www.brickowl.com). Their terms require a link
// back wherever their prices are shown. Prices come in GBP; we convert to USD.

import { catalogHasSet } from "./catalog";

const BASE = process.env.BRICKOWL_API_BASE || "https://api.brickowl.com/v1";
const FX_URL = process.env.BRICKOWL_FX_URL || "https://api.frankfurter.dev/v1/latest?base=GBP&symbols=USD";
const USER_AGENT = "BrickLog/1.0 (personal collection tracker)";

export function brickOwlConfigured(): boolean {
  return Boolean(process.env.BRICKOWL_API_KEY?.trim());
}

export function brickOwlLink(setNumber: string): string {
  const number = /-\d+$/.test(setNumber) ? setNumber : `${setNumber}-1`;
  return `https://www.brickowl.com/search/catalog?query=${encodeURIComponent(number)}&jump=1&cat=3&utm_source=BrickLog`;
}

async function owl<T>(path: string, params: Record<string, string>, attempt = 0): Promise<T | null> {
  const url = `${BASE}/${path}?${new URLSearchParams(params).toString()}`;
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${process.env.BRICKOWL_API_KEY?.trim() ?? ""}`, "user-agent": USER_AGENT, accept: "application/json" },
    cache: "no-store",
  });
  if (response.status === 401 || response.status === 403) {
    const detail = (await response.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 160);
    throw new Error(`Brick Owl said ${response.status} for ${path}${detail ? `: ${detail}` : ""}. Check that the key is correct and allowed to read the catalog.`);
  }
  if (response.status === 429) {
    // Wait out the per-minute limit and try again before giving up.
    if (attempt >= 2) throw new Error("Brick Owl rate limit reached. Try again in a minute.");
    const wait = Math.min(Number(response.headers.get("retry-after")) || 20, 40);
    await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    return owl<T>(path, params, attempt + 1);
  }
  if (response.status === 404) return null;
  if (!response.ok) return null;
  return (await response.json()) as T;
}

export async function gbpToUsd(): Promise<number> {
  const response = await fetch(FX_URL, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not get the pound to dollar exchange rate.");
  const data = (await response.json()) as { rates?: { USD?: number } };
  const rate = data.rates?.USD;
  if (!rate || !Number.isFinite(rate) || rate <= 0) throw new Error("Could not get the pound to dollar exchange rate.");
  return rate;
}

async function findBoid(setNumber: string): Promise<string | null> {
  const id = /-\d+$/.test(setNumber) ? setNumber : `${setNumber}-1`;
  const data = await owl<{ boids?: string[] }>("catalog/id_lookup", { id, type: "Set", id_type: "set_number" });
  return data?.boids?.[0] ?? null;
}

export type SetPrices = { newGbp: number | null; usedGbp: number | null };

function pick(data: Record<string, string>, keys: string[]): number | null {
  for (const key of keys) {
    const value = Number(data[key]);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return null;
}

// Recent sold average first, then the 2-year average, then the current
// asking average. Sold prices are a better "worth" than asking prices.
export async function lookupSetPrices(setNumber: string): Promise<SetPrices | "not-found"> {
  const boid = await findBoid(setNumber);
  if (!boid) return "not-found";
  const data = await owl<Record<string, string>>("catalog/price_history", { boid });
  if (!data) return { newGbp: null, usedGbp: null };
  return {
    newGbp: pick(data, ["6months_average_new", "2year_average_new", "current_average_new"]),
    usedGbp: pick(data, ["6months_average_used", "2year_average_used", "current_average_used"]),
  };
}

// Shopping mode asks for the same set many times, so keep answers for a while.
const TTL_MS = 6 * 60 * 60 * 1000;
const cache = globalThis as unknown as {
  owlRate?: { value: number; at: number };
  owlPrices?: Map<string, { at: number; value: SetPrices | "not-found" }>;
};

export async function cachedRate(): Promise<number> {
  if (cache.owlRate && Date.now() - cache.owlRate.at < TTL_MS) return cache.owlRate.value;
  const value = await gbpToUsd();
  cache.owlRate = { value, at: Date.now() };
  return value;
}

export async function cachedSetPrices(setNumber: string): Promise<SetPrices | "not-found"> {
  cache.owlPrices ??= new Map();
  const key = setNumber.replace(/-1$/, "");
  const hit = cache.owlPrices.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value;
  const value = await lookupSetPrices(key);
  cache.owlPrices.set(key, { at: Date.now(), value });
  return value;
}

// ---- Minifigures ---------------------------------------------------------
// A minifigure is looked up by its Rebrickable ID (fig-001071), the same ID the
// catalog search gives. Prices are informational and never added to a set's
// or the collection's value.

export async function lookupFigPrices(figNumber: string): Promise<SetPrices | "not-found"> {
  const idData = await owl<{ boids?: string[] }>("catalog/id_lookup", { id: figNumber, type: "Minifigure", id_type: "rebrickable_id" });
  const boid = idData?.boids?.[0];
  if (!boid) return "not-found";
  const data = await owl<Record<string, string>>("catalog/price_history", { boid });
  if (!data) return { newGbp: null, usedGbp: null };
  return {
    newGbp: pick(data, ["6months_average_new", "2year_average_new", "current_average_new"]),
    usedGbp: pick(data, ["6months_average_used", "2year_average_used", "current_average_used"]),
  };
}

export function brickOwlFigLink(figNumber: string): string {
  return `https://www.brickowl.com/search/catalog?query=${encodeURIComponent(figNumber)}&jump=1&utm_source=BrickLog`;
}

// ---- LEGO item numbers ---------------------------------------------------
// Promotional sets and instruction booklets carry a 7-digit item number
// (6392343, 6393176) that differs from the set number the catalog uses
// (5006911, 40483). Brick Owl lists both, for the set and for its booklet.

type ItemType = "Set" | "Instructions";
const idCache = globalThis as unknown as { owlSetIds?: Partial<Record<ItemType, Promise<Map<string, string[]>>>> };

// Every set number Brick Owl knows for each item (about 20,000 sets). Kept in
// memory; it costs one of the 100 daily list requests.
function boidSetNumbers(type: ItemType): Promise<Map<string, string[]>> {
  idCache.owlSetIds ??= {};
  idCache.owlSetIds[type] ??= (async () => {
    const data = await owl<{ boids?: Record<string, string[]> }>("catalog/id_list", { type, id_type: "set_number" });
    return new Map(Object.entries(data?.boids ?? {}));
  })().catch((error: unknown) => {
    idCache.owlSetIds![type] = undefined;
    throw error;
  });
  return idCache.owlSetIds[type]!;
}

// "" when Brick Owl does not know the number or has no set number the catalog knows.
export async function setNumberFromItemNumber(itemNumber: string): Promise<string> {
  if (!brickOwlConfigured() || !/^\d{6,7}$/.test(itemNumber)) return "";
  for (const type of ["Set", "Instructions"] as const) {
    let lookup = await owl<{ boids?: string[] }>("catalog/id_lookup", { id: itemNumber, type, id_type: "item_no" });
    if (!lookup?.boids?.length) lookup = await owl<{ boids?: string[] }>("catalog/id_lookup", { id: itemNumber, type });
    const boids = lookup?.boids ?? [];
    if (boids.length === 0) continue;
    const map = await boidSetNumbers(type);
    for (const boid of boids) {
      for (const id of map.get(boid) ?? []) {
        const base = id.replace(/-\d+$/, "");
        if (base !== itemNumber && /^\d{4,7}$/.test(base) && (await catalogHasSet(base))) return base;
      }
    }
  }
  return "";
}
