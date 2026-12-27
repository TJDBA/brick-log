import { gunzipSync } from "node:zlib";
import { parseCsv } from "./csv";
import type { LookupResult, MinifigLookupResult } from "./types";
import { normalizeSetNumber } from "./scan-parse";

type CatalogSet = {
  setNum: string;
  name: string;
  year: number | null;
  themeId: string;
  pieces: number | null;
  imageUrl: string;
};

type Catalog = {
  sets: Map<string, CatalogSet>;
  byBase: Map<string, CatalogSet[]>;
  themes: Map<string, { name: string; parentId: string }>;
};

type MinifigCatalog = {
  figs: Map<string, MinifigLookupResult>;
  bySet: Map<string, Array<{ figNumber: string; name: string; quantity: number; imageUrl: string }>>;
};

const cache = globalThis as unknown as {
  legoCatalog?: Promise<Catalog>;
  legoMinifigs?: Promise<MinifigCatalog>;
};

const THEME_ALIASES: Record<string, string> = {
  "LEGO Ideas and CUUSOO": "Ideas",
  "Super Heroes Marvel": "Marvel",
  "Super Heroes DC": "DC",
};

async function downloadCsv(url: string): Promise<string[][]> {
  const response = await fetch(url, {
    headers: { accept: "application/octet-stream" },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Catalog download failed (${response.status})`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  const csv = gunzipSync(buffer).toString("utf8");
  return parseCsv(csv);
}

async function loadCatalog(): Promise<Catalog> {
  const [setRows, themeRows] = await Promise.all([
    downloadCsv("https://cdn.rebrickable.com/media/downloads/sets.csv.gz"),
    downloadCsv("https://cdn.rebrickable.com/media/downloads/themes.csv.gz"),
  ]);

  const themes = new Map<string, { name: string; parentId: string }>();
  for (const row of themeRows.slice(1)) {
    const id = row[0]?.trim() ?? "";
    if (!id) continue;
    themes.set(id, { name: row[1]?.trim() ?? "", parentId: row[2]?.trim() ?? "" });
  }

  const sets = new Map<string, CatalogSet>();
  const byBase = new Map<string, CatalogSet[]>();
  for (const row of setRows.slice(1)) {
    const setNum = row[0]?.trim() ?? "";
    if (!setNum) continue;
    const entry: CatalogSet = {
      setNum,
      name: row[1]?.trim() ?? "",
      year: toInt(row[2]),
      themeId: row[3]?.trim() ?? "",
      pieces: toInt(row[4]),
      imageUrl: safeImageUrl(row[5]?.trim() ?? ""),
    };
    sets.set(setNum.toLowerCase(), entry);
    const base = setNum.split("-")[0]?.toLowerCase() ?? setNum.toLowerCase();
    const list = byBase.get(base) ?? [];
    list.push(entry);
    byBase.set(base, list);
  }

  return { sets, byBase, themes };
}

function toInt(value: string | undefined): number | null {
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function safeImageUrl(value: string): string {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
  } catch {
    return "";
  }
  return "";
}

function themeName(catalog: Catalog, themeId: string): string {
  let current = themeId;
  let name = "";
  const seen = new Set<string>();
  while (current && !seen.has(current)) {
    seen.add(current);
    const theme = catalog.themes.get(current);
    if (!theme) break;
    name = theme.name;
    if (!theme.parentId) break;
    current = theme.parentId;
  }
  return THEME_ALIASES[name] ?? name;
}

function toLookup(catalog: Catalog, entry: CatalogSet): LookupResult {
  return {
    setNumber: entry.setNum.replace(/-1$/, "") === entry.setNum.split("-")[0] ? entry.setNum.split("-")[0]! : entry.setNum,
    name: entry.name,
    theme: themeName(catalog, entry.themeId),
    year: entry.year,
    pieces: entry.pieces,
    imageUrl: entry.imageUrl,
    minifigs: [],
  };
}

async function loadMinifigCatalog(): Promise<MinifigCatalog> {
  const [figRows, inventoryRows, inventoryFigRows] = await Promise.all([
    downloadCsv("https://cdn.rebrickable.com/media/downloads/minifigs.csv.gz"),
    downloadCsv("https://cdn.rebrickable.com/media/downloads/inventories.csv.gz"),
    downloadCsv("https://cdn.rebrickable.com/media/downloads/inventory_minifigs.csv.gz"),
  ]);

  const figs = new Map<string, MinifigLookupResult>();
  for (const row of figRows.slice(1)) {
    const figNumber = row[0]?.trim() ?? "";
    if (!figNumber) continue;
    figs.set(figNumber.toLowerCase(), {
      figNumber,
      name: row[1]?.trim() ?? figNumber,
      imageUrl: safeImageUrl(row[3]?.trim() ?? ""),
    });
  }

  const inventoryToSet = new Map<string, string>();
  const preferredInventory = new Map<string, { id: string; version: number }>();
  for (const row of inventoryRows.slice(1)) {
    const id = row[0]?.trim() ?? "";
    const version = Number(row[1] ?? "1");
    const setNum = row[2]?.trim().toLowerCase() ?? "";
    if (!id || !setNum) continue;
    const current = preferredInventory.get(setNum);
    if (!current || version < current.version) {
      preferredInventory.set(setNum, { id, version: Number.isFinite(version) ? version : 1 });
    }
  }
  for (const [setNum, entry] of preferredInventory) {
    inventoryToSet.set(entry.id, setNum);
  }

  const bySet = new Map<string, Array<{ figNumber: string; name: string; quantity: number; imageUrl: string }>>();
  for (const row of inventoryFigRows.slice(1)) {
    const inventoryId = row[0]?.trim() ?? "";
    const figNumber = row[1]?.trim() ?? "";
    const setNum = inventoryToSet.get(inventoryId);
    if (!setNum || !figNumber) continue;
    const fig = figs.get(figNumber.toLowerCase());
    const list = bySet.get(setNum) ?? [];
    list.push({
      figNumber,
      name: fig?.name ?? figNumber,
      quantity: toInt(row[2]) ?? 1,
      imageUrl: fig?.imageUrl ?? "",
    });
    bySet.set(setNum, list);
  }

  return { figs, bySet };
}

async function minifigCatalog(): Promise<MinifigCatalog> {
  cache.legoMinifigs ??= loadMinifigCatalog().catch((error: unknown) => {
    cache.legoMinifigs = undefined;
    throw error;
  });
  return cache.legoMinifigs;
}

export async function lookupSetMinifigs(rawSetNumber: string) {
  const query = normalizeSetNumber(rawSetNumber).toLowerCase();
  if (!query) return [];
  const catalog = await minifigCatalog();
  return catalog.bySet.get(query) ?? catalog.bySet.get(`${query}-1`) ?? catalog.bySet.get(query.split("-")[0] + "-1") ?? [];
}

export async function lookupMinifig(rawFigNumber: string): Promise<MinifigLookupResult | null> {
  const query = rawFigNumber.trim().toLowerCase();
  if (!query) return null;
  const catalog = await minifigCatalog();
  return catalog.figs.get(query) ?? catalog.figs.get(query.startsWith("fig-") ? query : `fig-${query}`) ?? null;
}

export async function lookupSet(rawSetNumber: string): Promise<LookupResult | null> {
  const query = normalizeSetNumber(rawSetNumber).toLowerCase();
  if (!query) return null;
  cache.legoCatalog ??= loadCatalog().catch((error: unknown) => {
    cache.legoCatalog = undefined;
    throw error;
  });
  const catalog = await cache.legoCatalog;

  const exact = catalog.sets.get(query) ?? catalog.sets.get(`${query}-1`);
  const base = query.split("-")[0] ?? query;
  const variants = catalog.byBase.get(base) ?? [];
  const preferred =
    exact ?? variants.find((entry) => entry.setNum.toLowerCase() === `${base}-1`) ?? variants[0];
  if (!preferred) return null;
  const result = toLookup(catalog, preferred);
  try {
    result.minifigs = await lookupSetMinifigs(preferred.setNum);
  } catch {
    result.minifigs = [];
  }
  return result;
}
