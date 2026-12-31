import {
  CONDITIONS,
  FIG_STATUSES,
  STATUSES,
  type FigStatus,
  type MinifigInput,
  type SetCondition,
  type SetInput,
  type SetStatus,
} from "./types";
import { canonicalBarcode } from "./barcode";

const MAX_TEXT = 200;
const MAX_NOTES = 4000;
const MAX_URL = 2000;

export function cleanText(value: unknown, max = MAX_TEXT): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

export function cleanOptionalInt(value: unknown, min: number, max: number): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  const rounded = Math.round(n);
  if (rounded < min || rounded > max) return null;
  return rounded;
}

export function cleanPrice(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1_000_000) return null;
  return Math.round(n * 100) / 100;
}

export function cleanDate(value: unknown): string | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const text = value.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  return text;
}

export function cleanImageUrl(value: unknown): string {
  const text = cleanText(value, MAX_URL);
  if (!text) return "";
  try {
    const url = new URL(text);
    if (url.protocol === "https:" || url.protocol === "http:") return url.toString();
  } catch {
    return "";
  }
  return "";
}

export function cleanStatus(value: unknown): SetStatus {
  if (typeof value === "string") {
    const key = value.trim().toLowerCase().replace(/[_-]+/g, " ");
    if (key === "in box" || key === "inbox" || key === "backlog") return "unbuilt";
  }
  return STATUSES.includes(value as SetStatus) ? (value as SetStatus) : "unbuilt";
}

export function cleanCondition(value: unknown): SetCondition {
  return CONDITIONS.includes(value as SetCondition) ? (value as SetCondition) : "complete_box";
}

export function parseSetInput(body: unknown, partial = false): SetInput & Partial<SetInput> {
  if (typeof body !== "object" || body === null) {
    throw new Error("Invalid set data");
  }
  const data = body as Record<string, unknown>;
  const setNumber = cleanText(data.setNumber, 32);
  const name = cleanText(data.name, 160);

  if (!partial) {
    if (!setNumber) throw new Error("Set number is required");
    if (!name) throw new Error("Set name is required");
  }

  const input: SetInput = {
    setNumber,
    name,
  };

  if (partial) {
    if (data.setNumber === undefined) delete (input as { setNumber?: string }).setNumber;
    if (data.name === undefined) delete (input as { name?: string }).name;
  }

  if (!partial || data.theme !== undefined) input.theme = cleanText(data.theme, 80);
  if (!partial || data.year !== undefined) input.year = cleanOptionalInt(data.year, 1949, 2100);
  if (!partial || data.pieces !== undefined) input.pieces = cleanOptionalInt(data.pieces, 0, 200_000);
  if (!partial || data.quantity !== undefined) {
    input.quantity = cleanOptionalInt(data.quantity, 1, 999) ?? 1;
  }
  if (!partial || data.status !== undefined) input.status = cleanStatus(data.status);
  if (!partial || data.condition !== undefined) input.condition = cleanCondition(data.condition);
  if (!partial || data.purchasePrice !== undefined) input.purchasePrice = cleanPrice(data.purchasePrice);
  if (!partial || data.estimatedValue !== undefined) input.estimatedValue = cleanPrice(data.estimatedValue);
  if (!partial || data.retailPrice !== undefined) input.retailPrice = cleanPrice(data.retailPrice);
  if (!partial || data.purchaseDate !== undefined) input.purchaseDate = cleanDate(data.purchaseDate);
  if (!partial || data.location !== undefined) input.location = cleanText(data.location, 120);
  if (!partial || data.notes !== undefined) input.notes = cleanText(data.notes, MAX_NOTES);
  if (!partial || data.imageUrl !== undefined) input.imageUrl = cleanImageUrl(data.imageUrl);
  if (!partial || data.barcode !== undefined) {
    const barcode = cleanText(data.barcode, 32);
    input.barcode = barcode ? canonicalBarcode(barcode) || barcode.replace(/[^\dA-Za-z-]/g, "").slice(0, 32) : "";
  }
  if (!partial || data.lightKits !== undefined) input.lightKits = cleanOptionalInt(data.lightKits, 0, 99) ?? 0;
  if (data.isSample === true) input.isSample = true;

  if (partial) {
    if (data.setNumber !== undefined && !setNumber) throw new Error("Set number is required");
    if (data.name !== undefined && !name) throw new Error("Set name is required");
  }

  return input;
}

export function cleanFigStatus(value: unknown): FigStatus {
  return FIG_STATUSES.includes(value as FigStatus) ? (value as FigStatus) : "owned";
}

export function parseMinifigInput(body: unknown, partial = false): MinifigInput {
  if (typeof body !== "object" || body === null) throw new Error("Invalid minifigure data");
  const data = body as Record<string, unknown>;
  const name = cleanText(data.name, 160);
  if (!partial && !name) throw new Error("Minifigure name is required");
  if (partial && data.name !== undefined && !name) throw new Error("Minifigure name is required");
  const input: MinifigInput = { name };
  if (!partial || data.figNumber !== undefined) input.figNumber = cleanText(data.figNumber, 40);
  if (!partial || data.series !== undefined) input.series = cleanText(data.series, 80);
  if (!partial || data.quantity !== undefined) input.quantity = cleanOptionalInt(data.quantity, 1, 999) ?? 1;
  if (!partial || data.status !== undefined) input.status = cleanFigStatus(data.status);
  if (!partial || data.condition !== undefined) input.condition = data.condition === "new" ? "new" : "used";
  if (!partial || data.imageUrl !== undefined) input.imageUrl = cleanImageUrl(data.imageUrl);
  if (data.isSample === true) input.isSample = true;
  if (partial && data.name === undefined) delete (input as { name?: string }).name;
  return input;
}

export function parsePhotoDataUrl(value: unknown): { mime: string; bytes: Buffer } {
  if (typeof value !== "string") throw new Error("Photo is required");
  const match = value.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) throw new Error("Photo must be a JPEG, PNG, or WebP image");
  const mime = match[1]!;
  const bytes = Buffer.from(match[2]!, "base64");
  if (bytes.length === 0) throw new Error("Photo is empty");
  if (bytes.length > 1_500_000) throw new Error("Photo is too large");
  return { mime, bytes };
}
