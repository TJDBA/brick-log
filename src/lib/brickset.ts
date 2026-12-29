// Original US retail prices from Brickset (https://brickset.com).

const BASE = process.env.BRICKSET_API_BASE || "https://brickset.com/api/v3.asmx";

export function bricksetConfigured(): boolean {
  return Boolean(process.env.BRICKSET_API_KEY?.trim());
}

export class BricksetLimitError extends Error {}

export function bricksetLink(setNumber: string): string {
  const number = /-\d+$/.test(setNumber) ? setNumber : `${setNumber}-1`;
  return `https://brickset.com/sets/${encodeURIComponent(number)}`;
}

// ASMX web services answer with JSON, a {"d": ...} wrapper, or JSON text
// inside an XML <string> element. Accept all three.
function parseBody(text: string): unknown {
  let body = text.trim();
  if (body.startsWith("<")) {
    const inner = body.match(/<string[^>]*>([\s\S]*?)<\/string>/i)?.[1] ?? "";
    body = inner
      .replace(/&quot;/g, '"')
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&apos;/g, "'")
      .replace(/&amp;/g, "&");
  }
  const parsed = JSON.parse(body) as unknown;
  if (parsed && typeof parsed === "object" && "d" in parsed) {
    const d = (parsed as { d: unknown }).d;
    return typeof d === "string" ? (JSON.parse(d) as unknown) : d;
  }
  return parsed;
}

type BricksetSet = { LEGOCom?: { US?: { retailPrice?: number | null } } };

// null: Brickset has the set but no US retail price. "not-found": no such set.
export async function lookupRetailPrice(setNumber: string): Promise<number | null | "not-found"> {
  const number = /-\d+$/.test(setNumber) ? setNumber : `${setNumber}-1`;
  const url = `${BASE}/getSets?${new URLSearchParams({
    apiKey: process.env.BRICKSET_API_KEY?.trim() ?? "",
    userHash: "",
    params: JSON.stringify({ setNumber: number, pageSize: 1 }),
  }).toString()}`;
  const response = await fetch(url, { headers: { accept: "application/json" }, cache: "no-store" });
  if (!response.ok) throw new Error(`Brickset answered ${response.status}.`);
  const data = parseBody(await response.text()) as { status?: string; message?: string; sets?: BricksetSet[] };
  if (data.status && data.status !== "success") {
    const message = data.message ?? "unknown error";
    if (/limit/i.test(message)) throw new BricksetLimitError(message);
    throw new Error(`Brickset said: ${message}`);
  }
  const first = data.sets?.[0];
  if (!first) return "not-found";
  const price = first.LEGOCom?.US?.retailPrice;
  return typeof price === "number" && price > 0 ? price : null;
}

const cache = globalThis as unknown as { bricksetRetail?: Map<string, { at: number; value: number | null | "not-found" }> };

export async function cachedRetailPrice(setNumber: string): Promise<number | null | "not-found"> {
  cache.bricksetRetail ??= new Map();
  const key = setNumber.replace(/-1$/, "");
  const hit = cache.bricksetRetail.get(key);
  if (hit && Date.now() - hit.at < 24 * 60 * 60 * 1000) return hit.value;
  const value = await lookupRetailPrice(key);
  cache.bricksetRetail.set(key, { at: Date.now(), value });
  return value;
}
