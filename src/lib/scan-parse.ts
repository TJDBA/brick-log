import { canonicalBarcode, digitsOnly, looksLikeRetailBarcode } from "./barcode";

const GO_PATH = /(?:^|\/)GO\/\d+\//i;
const INSTRUCTION_PDF = /product\.bi(?:\.core)?\.pdf\/\d+\.pdf/i;

export type ParsedScan = {
  kind: "barcode" | "qr" | "text";
  raw: string;
  barcode: string;
  setNumber: string;
  needsSetNumber: boolean;
};

export function normalizeSetNumber(value: string): string {
  const trimmed = value.trim();
  const match = trimmed.match(/^(\d{3,7})(?:-(\d{1,2}))?$/);
  if (!match) return trimmed;
  return match[2] ? `${match[1]}-${match[2]}` : match[1];
}

// Instruction-booklet QR codes look like
//   https://lego.com/GO/38/0042171/6509262/JVSKX95JPPVHQHRQ5
// and redirect to https://redirect.prod.dbix.i.lego.com/0042171/6509262/...
// The first 7-digit segment is the set number, zero-padded (0042171 = 42171);
// the second is the booklet's own element ID, not a set number.
const BOOKLET_GO = /lego\.com\/GO\/\d+\/(\d{7})\/\d{6,8}(?:\/|$)/i;
const BOOKLET_REDIRECT = /dbix\.i\.lego\.com\/(\d{7})\/\d{6,8}(?:\/|$)/i;

export function bookletSetNumber(payload: string): string {
  const match = payload.match(BOOKLET_GO) ?? payload.match(BOOKLET_REDIRECT);
  if (!match?.[1]) return "";
  const set = match[1].replace(/^0+/, "");
  return /^\d{3,7}$/.test(set) ? set : "";
}

export function extractSetNumber(payload: string): string {
  const text = payload.trim();
  if (!text) return "";

  if (/^\d{3,7}(?:-\d{1,2})?$/.test(text)) {
    return normalizeSetNumber(text);
  }

  const booklet = bookletSetNumber(text);
  if (booklet) return booklet;

  if (GO_PATH.test(text) || /lego\.com\/scan\?/i.test(text) || INSTRUCTION_PDF.test(text)) {
    return "";
  }

  try {
    const url = new URL(text);
    const params = ["set", "setNumber", "set_number", "setnum", "product", "sku", "id"];
    for (const key of params) {
      const value = url.searchParams.get(key);
      if (value && /^\d{3,7}(?:-\d{1,2})?$/.test(value.trim())) {
        return normalizeSetNumber(value);
      }
    }

    const path = decodeURIComponent(url.pathname);
    const patterns = [
      /\/building-instructions\/(\d{3,7})(?:-\d{1,2})?/i,
      /\/sets\/(\d{3,7})(?:-\d{1,2})?/i,
      /\/product\/[^/]*?-(\d{4,7})(?:-\d{1,2})?(?:\/|$)/i,
      /\/(\d{4,7})(?:-\d{1,2})?(?:\/|$)/,
    ];
    for (const pattern of patterns) {
      const match = path.match(pattern);
      if (match?.[1]) return normalizeSetNumber(match[1]);
    }
  } catch {
    // Not a URL; fall through to text patterns.
  }

  const labeled = text.match(/\b(?:set|lego)\s*#?\s*(\d{4,7})(?:-\d{1,2})?\b/i);
  if (labeled?.[1]) return normalizeSetNumber(labeled[1]);

  return "";
}

export function parseScanPayload(rawInput: string, formatHint = ""): ParsedScan {
  const raw = rawInput.trim();
  const format = formatHint.toLowerCase();
  const barcodeLike =
    looksLikeRetailBarcode(raw) ||
    ["ean13", "ean-13", "ean_13", "upca", "upc-a", "upc_a", "upce", "upc-e", "upc_e", "code128", "code-128", "code_128"].includes(
      format,
    );

  if (barcodeLike && digitsOnly(raw).length >= 8) {
    return {
      kind: "barcode",
      raw,
      barcode: canonicalBarcode(raw),
      setNumber: "",
      needsSetNumber: false,
    };
  }

  const setNumber = extractSetNumber(raw);
  const isQr = format.includes("qr") || /^https?:\/\//i.test(raw) || raw.length > 14;
  return {
    kind: isQr ? "qr" : "text",
    raw,
    barcode: "",
    setNumber,
    needsSetNumber: setNumber === "",
  };
}
