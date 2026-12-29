import { barcodeVariants } from "./barcode";
import { sql } from "./db";

export type SavedBarcode = { setNumber: string; title: string };

// A barcode we have seen on a saved set. Checked before any online lookup.
export async function findSavedBarcode(owner: string, barcode: string): Promise<SavedBarcode | null> {
  const variants = barcodeVariants(barcode);
  if (variants.length === 0) return null;
  const marks = variants.map((_, index) => `$${index + 2}`).join(",");
  const rows = await sql<{ set_number: string; title: string }>(
    `select set_number, title from barcodes where owner = $1 and barcode in (${marks})
     order by updated_at desc limit 1`,
    [owner, ...variants],
  );
  return rows[0] ? { setNumber: rows[0].set_number, title: rows[0].title } : null;
}

// Saving a set with a barcode (or editing it) teaches the app that barcode.
// A later save for the same barcode replaces the old answer, so a wrong
// guess is fixed by correcting the set once.
export async function rememberBarcode(owner: string, barcode: string, setNumber: string, title: string): Promise<void> {
  if (!barcode || !setNumber) return;
  await sql(
    `insert into barcodes (owner, barcode, set_number, title) values ($1,$2,$3,$4)
     on conflict (owner, barcode) do update set set_number = excluded.set_number,
       title = excluded.title, updated_at = datetime('now')`,
    [owner, barcode, setNumber, title],
  );
}
