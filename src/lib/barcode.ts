export function digitsOnly(value: string): string {
  return value.replace(/\D+/g, "");
}

export function expandUpcE(raw: string): string | null {
  const digits = digitsOnly(raw);
  let numberSystem = "0";
  let body = "";
  let check = "";

  if (digits.length === 8) {
    numberSystem = digits[0] ?? "0";
    body = digits.slice(1, 7);
    check = digits[7] ?? "";
  } else if (digits.length === 7) {
    numberSystem = digits[0] ?? "0";
    body = digits.slice(1, 7);
  } else if (digits.length === 6) {
    body = digits;
  } else {
    return null;
  }

  if (body.length !== 6) return null;
  const d = body.split("");
  const last = d[5];
  let manufacturer = "";
  let product = "";

  if (last === "0" || last === "1" || last === "2") {
    manufacturer = `${d[0]}${d[1]}${last}00`;
    product = `00${d[2]}${d[3]}${d[4]}`;
  } else if (last === "3") {
    manufacturer = `${d[0]}${d[1]}${d[2]}00`;
    product = `000${d[3]}${d[4]}`;
  } else if (last === "4") {
    manufacturer = `${d[0]}${d[1]}${d[2]}${d[3]}0`;
    product = `0000${d[4]}`;
  } else {
    manufacturer = `${d[0]}${d[1]}${d[2]}${d[3]}${d[4]}`;
    product = `0000${last}`;
  }

  const upcA = `${numberSystem}${manufacturer}${product}${check || upcCheckDigit(`${numberSystem}${manufacturer}${product}`)}`;
  return upcA.length === 12 ? upcA : null;
}

function upcCheckDigit(eleven: string): string {
  let sum = 0;
  for (let i = 0; i < 11; i += 1) {
    const n = Number(eleven[i] ?? "0");
    sum += i % 2 === 0 ? n * 3 : n;
  }
  return String((10 - (sum % 10)) % 10);
}

export function barcodeVariants(raw: string): string[] {
  const digits = digitsOnly(raw);
  const variants = new Set<string>();
  if (digits) variants.add(digits);

  if (digits.length === 12) variants.add(`0${digits}`);
  if (digits.length === 13 && digits.startsWith("0")) variants.add(digits.slice(1));

  const expanded = expandUpcE(digits);
  if (expanded) {
    variants.add(expanded);
    variants.add(`0${expanded}`);
  }

  return [...variants];
}

export function canonicalBarcode(raw: string): string {
  const variants = barcodeVariants(raw);
  const ean = variants.find((value) => value.length === 13);
  return ean ?? variants[0] ?? "";
}

export function looksLikeRetailBarcode(raw: string): boolean {
  const digits = digitsOnly(raw);
  return digits.length >= 8 && digits.length <= 14 && digits === raw.replace(/[\s-]/g, "");
}
