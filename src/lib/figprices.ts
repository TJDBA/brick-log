import { brickOwlConfigured, cachedRate, lookupFigPrices } from "./brickowl";
import { sql } from "./db";

export type FigPrice = { newUsd: number | null; usedUsd: number | null; found: boolean; updated: string };

const FRESH_DAYS = 7;

type Row = { fig_number: string; new_usd: number | null; used_usd: number | null; found: number; updated_at: string; fresh: number };

function toPrice(row: Row): FigPrice {
  return { newUsd: row.new_usd, usedUsd: row.used_usd, found: row.found === 1, updated: row.updated_at.slice(0, 10) };
}

// Everything saved so far, for showing prices in a list without calling Brick Owl.
export async function savedFigPrices(): Promise<Record<string, FigPrice>> {
  const rows = await sql<Row>("select fig_number, new_usd, used_usd, found, updated_at, 1 as fresh from fig_prices where found = 1");
  return Object.fromEntries(rows.map((row) => [row.fig_number, toPrice(row)]));
}

async function saved(figNumber: string): Promise<Row | null> {
  const rows = await sql<Row>(
    `select fig_number, new_usd, used_usd, found, updated_at,
            (updated_at > datetime('now', '-${FRESH_DAYS} days')) as fresh
     from fig_prices where fig_number = $1`,
    [figNumber],
  );
  return rows[0] ?? null;
}

// The saved price if it is recent, otherwise a fresh lookup that is saved.
export async function figPrice(figNumber: string): Promise<FigPrice | null> {
  const key = figNumber.trim().toLowerCase();
  if (!/^fig-\d+$/.test(key)) return null;
  const existing = await saved(key);
  if (existing && existing.fresh) return existing.found === 1 ? toPrice(existing) : null;
  if (!brickOwlConfigured()) return existing && existing.found === 1 ? toPrice(existing) : null;

  const [prices, rate] = await Promise.all([lookupFigPrices(key), cachedRate()]);
  const found = prices !== "not-found" && (prices.newGbp !== null || prices.usedGbp !== null);
  const toUsd = (gbp: number | null) => (gbp === null ? null : Math.round(gbp * rate * 100) / 100);
  const newUsd = prices === "not-found" ? null : toUsd(prices.newGbp);
  const usedUsd = prices === "not-found" ? null : toUsd(prices.usedGbp);
  await sql(
    `insert into fig_prices (fig_number, new_usd, used_usd, found, updated_at) values ($1,$2,$3,$4,datetime('now'))
     on conflict (fig_number) do update set new_usd = excluded.new_usd, used_usd = excluded.used_usd,
       found = excluded.found, updated_at = excluded.updated_at`,
    [key, newUsd, usedUsd, found ? 1 : 0],
  );
  return found ? { newUsd, usedUsd, found: true, updated: new Date().toISOString().slice(0, 10) } : null;
}

export async function staleFigNumbers(figNumbers: string[]): Promise<string[]> {
  const out: string[] = [];
  for (const fig of figNumbers) {
    const key = fig.trim().toLowerCase();
    if (!/^fig-\d+$/.test(key)) continue;
    const existing = await saved(key);
    if (!existing || !existing.fresh) out.push(key);
  }
  return out;
}
