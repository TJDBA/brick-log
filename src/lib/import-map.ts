import { headerKey } from "./csv";

export const IMPORT_FIELDS = [
  "setNumber",
  "name",
  "theme",
  "status",
  "quantity",
  "minifigures",
  "barcode",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

const ALIASES: Record<string, ImportField> = {
  setnumber: "setNumber",
  set: "setNumber",
  setno: "setNumber",
  number: "setNumber",
  setnum: "setNumber",
  name: "name",
  setname: "name",
  title: "name",
  theme: "theme",
  status: "status",
  built: "status",
  quantity: "quantity",
  qty: "quantity",
  minifigures: "minifigures",
  minifigs: "minifigures",
  minifigure: "minifigures",
  figs: "minifigures",
  barcode: "barcode",
  upc: "barcode",
  ean: "barcode",
};

export function suggestMapping(headers: string[]): Record<string, ImportField | ""> {
  const mapping: Record<string, ImportField | ""> = {};
  for (const header of headers) {
    mapping[header] = ALIASES[headerKey(header)] ?? "";
  }
  return mapping;
}
