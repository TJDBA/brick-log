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

type FigIndexEntry = {
  fig: MinifigLookupResult;
  nameLower: string;
  /** Lower-cased name + fig id + the sets the figure comes in. */
  haystack: string;
  setHint: string;
  series: string;
};

export type MinifigSearchResult = MinifigLookupResult & { setHint: string; series: string };

const cache = globalThis as unknown as {
  legoCatalog?: Promise<Catalog>;
  legoMinifigs?: Promise<MinifigCatalog>;
  legoFigIndex?: Promise<FigIndexEntry[]>;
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

async function setCatalog(): Promise<Catalog> {
  cache.legoCatalog ??= loadCatalog().catch((error: unknown) => {
    cache.legoCatalog = undefined;
    throw error;
  });
  return cache.legoCatalog;
}

async function figIndex(): Promise<FigIndexEntry[]> {
  cache.legoFigIndex ??= (async () => {
    const [figCatalog, sets] = await Promise.all([minifigCatalog(), setCatalog()]);
    // Which sets does each figure come in? Their names carry the series
    // ("Collectible Minifigures Series 25") that figure names often lack.
    // Collectible Minifigures sit in a sub-theme such as "Series 8 Minifigures",
    // so the theme names are searched too.
    const setNames = new Map<string, string[]>();
    const themeNames = new Map<string, string[]>();
    function themeChain(themeId: string): string[] {
      const names: string[] = [];
      const seen = new Set<string>();
      let current = themeId;
      while (current && !seen.has(current)) {
        seen.add(current);
        const theme = sets.themes.get(current);
        if (!theme) break;
        names.push(theme.name);
        current = theme.parentId;
      }
      return names;
    }
    for (const [setNum, list] of figCatalog.bySet) {
      const set = sets.sets.get(setNum);
      const label = set ? `${set.name}` : setNum;
      const chain = set ? themeChain(set.themeId) : [];
      for (const item of list) {
        const key = item.figNumber.toLowerCase();
        const names = setNames.get(key) ?? [];
        if (names.length < 4 && !names.includes(label)) names.push(label);
        setNames.set(key, names);
        const themes = themeNames.get(key) ?? [];
        for (const name of chain) if (themes.length < 8 && !themes.includes(name)) themes.push(name);
        themeNames.set(key, themes);
      }
    }
    const index: FigIndexEntry[] = [];
    for (const [key, fig] of figCatalog.figs) {
      const names = setNames.get(key) ?? [];
      const themes = themeNames.get(key) ?? [];
      const series = [...themes, ...names].map((name) => name.match(/series\s*\d+/i)?.[0]).find(Boolean) ?? "";
      index.push({
        fig,
        nameLower: fig.name.toLowerCase(),
        haystack: `${fig.name} ${fig.figNumber} ${names.join(" ")} ${themes.join(" ")}`.toLowerCase(),
        setHint: names[0] ?? "",
        series: series ? series.replace(/series\s*/i, "Series ") : "",
      });
    }
    return index;
  })().catch((error: unknown) => {
    cache.legoFigIndex = undefined;
    throw error;
  });
  return cache.legoFigIndex;
}

// Find minifigures by words from the name, the series, or the sets they
// come in. Every word must match somewhere; names that match rank first.
export async function searchMinifigs(rawQuery: string, limit = 30): Promise<MinifigSearchResult[]> {
  const words = rawQuery
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .filter(Boolean)
    .slice(0, 8);
  if (words.length === 0) return [];
  const index = await figIndex();
  // A word must start a word in the text ("pir" finds Pirate); a number must
  // be a whole word, so "8" finds Series 8 but not Series 80 or fig-008807.
  const matchers = words.map((word) => {
    const escaped = word.replace(/[^a-z0-9-]/g, "");
    return new RegExp(`(^|[^a-z0-9])${escaped}${/^\d+$/.test(escaped) ? "([^a-z0-9]|$)" : ""}`);
  });
  const scored: Array<{ entry: FigIndexEntry; score: number }> = [];
  for (const entry of index) {
    if (!matchers.every((matcher) => matcher.test(entry.haystack))) continue;
    let score = 0;
    if (words.every((word) => entry.nameLower.includes(word))) score += 10;
    if (entry.nameLower.startsWith(words[0]!)) score += 4;
    if (entry.nameLower === words.join(" ")) score += 6;
    score -= Math.min(entry.nameLower.length, 80) / 40;
    scored.push({ entry, score });
  }
  scored.sort((a, b) => b.score - a.score || a.entry.fig.name.localeCompare(b.entry.fig.name));
  return scored.slice(0, limit).map(({ entry }) => ({ ...entry.fig, setHint: entry.setHint, series: entry.series }));
}

// ---- Finding a set number from a product title -------------------------------
// Retailer listings carry a LEGO "item number" (6380186, 6550804) that
// Rebrickable does not know. The set number people use is in the title.

const TITLE_STOP = new Set([
  "the", "and", "of", "a", "an", "with", "in", "to", "for", "set", "lego", "building", "toy", "kit", "from", "by", "on",
]);

type NamedSet = { setNum: string; words: string[]; year: number | null; pieces: number | null };

const namedCache = globalThis as unknown as { legoNamedSets?: Promise<NamedSet[]> };

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[’']/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

async function namedSets(): Promise<NamedSet[]> {
  namedCache.legoNamedSets ??= setCatalog().then((catalog) => {
    const list: NamedSet[] = [];
    for (const entry of catalog.sets.values()) {
      if (!/^\d{4,7}-\d+$/.test(entry.setNum)) continue;
      const meaningful = words(entry.name).filter((word) => !TITLE_STOP.has(word));
      if (meaningful.length < 2) continue;
      list.push({ setNum: entry.setNum, words: meaningful, year: entry.year, pieces: entry.pieces });
    }
    return list;
  });
  return namedCache.legoNamedSets;
}

function shortSetNumber(setNum: string): string {
  return setNum.replace(/-1$/, "");
}

export async function catalogHasSet(rawSetNumber: string): Promise<boolean> {
  const query = normalizeSetNumber(rawSetNumber).toLowerCase();
  if (!query) return false;
  const catalog = await setCatalog();
  return catalog.sets.has(query) || catalog.byBase.has(query.split("-")[0] ?? query);
}

// Numbers in the text that are real catalog sets, in reading order. Years
// (2022) come last so "... 75290 ... 2022" picks the set.
export async function findSetNumberInText(text: string): Promise<string> {
  const catalog = await setCatalog();
  const found: string[] = [];
  for (const match of text.matchAll(/(?<![\d-])(\d{4,7})(?!\d)/g)) {
    const number = match[1]!;
    if (catalog.byBase.has(number) && !found.includes(number)) found.push(number);
  }
  const isYear = (value: string) => /^(19[89]\d|20[0-3]\d)$/.test(value);
  const ordered = [...found.filter((value) => !isYear(value)), ...found.filter(isYear)];
  return ordered[0] ?? "";
}

// No number in the title: find the one catalog set whose whole name appears
// in it (all of its words). Ties are broken by the piece count in the title,
// then the newest year; otherwise it is left unresolved.
export async function matchSetByTitle(title: string): Promise<string> {
  const raw = words(title);
  const titleWords = new Set(raw);
  // Retailers turn "Skywalker's" into "Skywalker s".
  raw.forEach((word, index) => {
    if (raw[index + 1] === "s") titleWords.add(`${word}s`);
  });
  if (titleWords.size < 2) return "";
  const list = await namedSets();
  let matches = list.filter((entry) => entry.words.every((word) => titleWords.has(word)));
  if (matches.length === 0) return "";
  const longest = Math.max(...matches.map((entry) => entry.words.length));
  matches = matches.filter((entry) => entry.words.length === longest);
  if (matches.length > 1) {
    const byPieces = matches.filter((entry) => entry.pieces !== null && titleWords.has(String(entry.pieces)));
    if (byPieces.length > 0) matches = byPieces;
  }
  if (matches.length > 1) {
    const newest = Math.max(...matches.map((entry) => entry.year ?? 0));
    const latest = matches.filter((entry) => (entry.year ?? 0) === newest);
    if (latest.length === 1) matches = latest;
  }
  const bases = new Set(matches.map((entry) => entry.setNum.split("-")[0]));
  return bases.size === 1 ? shortSetNumber(matches[0]!.setNum) : "";
}
