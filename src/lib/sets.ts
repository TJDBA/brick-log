import { randomUUID } from "node:crypto";
import { sql } from "./db";
import { barcodeVariants } from "./barcode";
import { rememberBarcode } from "./barcodes";
import type { CollectionSet, SetCondition, SetInput, SetStatus } from "./types";

const MAX_SETS = 3000;

type SetRow = {
  id: string;
  set_number: string;
  name: string;
  theme: string;
  year: number | string | null;
  pieces: number | string | null;
  quantity: number | string;
  status: string;
  condition: string;
  purchase_price: number | string | null;
  estimated_value: number | string | null;
  value_source: string;
  value_updated: string | null;
  retail_price: number | string | null;
  retail_source: string;
  purchase_date: string | Date | null;
  location: string;
  notes: string;
  image_url: string;
  barcode: string;
  light_kits: number | string;
  has_photo: boolean | string | number;
  is_sample: boolean | string | number;
  created_at: string | Date;
  updated_at: string | Date;
};

const LIST_COLUMNS = `
  id, set_number, name, theme, year, pieces, quantity, status, condition,
  purchase_price, estimated_value, value_source, value_updated, retail_price, retail_source, purchase_date, location, notes, image_url, barcode, light_kits,
  (photo_data is not null) as has_photo, is_sample, created_at, updated_at
`;

function asNumber(value: number | string | null): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function asBool(value: boolean | string | number): boolean {
  return value === true || value === "t" || value === "true" || value === 1 || value === "1";
}

function asDate(value: string | Date | null): string | null {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function asIso(value: string | Date): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export function mapSet(row: SetRow): CollectionSet {
  return {
    id: row.id,
    setNumber: row.set_number,
    name: row.name,
    theme: row.theme,
    year: asNumber(row.year),
    pieces: asNumber(row.pieces),
    quantity: asNumber(row.quantity) ?? 1,
    status: row.status as SetStatus,
    condition: row.condition as SetCondition,
    purchasePrice: asNumber(row.purchase_price),
    estimatedValue: asNumber(row.estimated_value),
    valueSource: (row.value_source || "") as CollectionSet["valueSource"],
    valueUpdated: row.value_updated,
    retailPrice: asNumber(row.retail_price),
    retailSource: (row.retail_source || "") as CollectionSet["retailSource"],
    purchaseDate: asDate(row.purchase_date),
    location: row.location,
    notes: row.notes,
    imageUrl: row.image_url,
    barcode: row.barcode,
    lightKits: asNumber(row.light_kits) ?? 0,
    hasPhoto: asBool(row.has_photo),
    isSample: asBool(row.is_sample),
    minifigs: [],
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

export async function listSets(owner: string): Promise<CollectionSet[]> {
  const rows = await sql<SetRow>(
    `select ${LIST_COLUMNS} from sets where owner = $1 order by created_at desc`,
    [owner],
  );
  return rows.map(mapSet);
}

export async function getSet(owner: string, id: string): Promise<CollectionSet | null> {
  const rows = await sql<SetRow>(`select ${LIST_COLUMNS} from sets where owner = $1 and id = $2`, [owner, id]);
  return rows[0] ? mapSet(rows[0]) : null;
}

export async function countSets(owner: string): Promise<number> {
  const rows = await sql<{ count: string | number }>("select count(*) as count from sets where owner = $1", [owner]);
  return Number(rows[0]?.count ?? 0);
}

export async function createSet(owner: string, input: SetInput): Promise<CollectionSet> {
  if ((await countSets(owner)) >= MAX_SETS) {
    throw new Error("Collection limit reached");
  }
  const id = randomUUID();
  await sql(
    `insert into sets (
      id, owner, set_number, name, theme, year, pieces, quantity, status, condition,
      purchase_price, purchase_date, location, notes, image_url, barcode, is_sample, light_kits, estimated_value, value_source, retail_price, retail_source
    ) values (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22
    )`,
    [
      id,
      owner,
      input.setNumber,
      input.name,
      input.theme ?? "",
      input.year ?? null,
      input.pieces ?? null,
      input.quantity ?? 1,
      input.status ?? "unbuilt",
      input.condition ?? "complete_box",
      input.purchasePrice ?? null,
      input.purchaseDate ?? null,
      input.location ?? "",
      input.notes ?? "",
      input.imageUrl ?? "",
      input.barcode ?? "",
      input.isSample === true,
      input.lightKits ?? 0,
      input.estimatedValue ?? null,
      input.estimatedValue === undefined || input.estimatedValue === null ? "" : (input.valueSource ?? "manual"),
      input.retailPrice ?? null,
      input.retailPrice === undefined || input.retailPrice === null ? "" : (input.retailSource ?? "manual"),
    ],
  );
  const created = await getSet(owner, id);
  if (!created) throw new Error("Could not save set");
  await rememberBarcode(owner, created.barcode, created.setNumber, created.name);
  return created;
}

export async function updateSet(owner: string, id: string, input: Partial<SetInput>): Promise<CollectionSet | null> {
  const current = await getSet(owner, id);
  if (!current) return null;
  const next = {
    setNumber: input.setNumber ?? current.setNumber,
    name: input.name ?? current.name,
    theme: input.theme ?? current.theme,
    year: input.year === undefined ? current.year : input.year,
    pieces: input.pieces === undefined ? current.pieces : input.pieces,
    quantity: input.quantity ?? current.quantity,
    status: input.status ?? current.status,
    condition: input.condition ?? current.condition,
    purchasePrice: input.purchasePrice === undefined ? current.purchasePrice : input.purchasePrice,
    purchaseDate: input.purchaseDate === undefined ? current.purchaseDate : input.purchaseDate,
    location: input.location ?? current.location,
    notes: input.notes ?? current.notes,
    imageUrl: input.imageUrl ?? current.imageUrl,
    barcode: input.barcode ?? current.barcode,
    lightKits: input.lightKits ?? current.lightKits,
    estimatedValue: input.estimatedValue === undefined ? current.estimatedValue : input.estimatedValue,
    valueSource:
      input.estimatedValue === undefined
        ? current.valueSource
        : input.estimatedValue === null
          ? ""
          : (input.valueSource ?? "manual"),
    retailPrice: input.retailPrice === undefined ? current.retailPrice : input.retailPrice,
    retailSource:
      input.retailPrice === undefined
        ? current.retailSource
        : input.retailPrice === null
          ? ""
          : (input.retailSource ?? "manual"),
    valueUpdated:
      input.estimatedValue === undefined || input.estimatedValue === current.estimatedValue
        ? current.valueUpdated
        : input.estimatedValue === null
          ? null
          : new Date().toISOString().slice(0, 10),
  };
  await sql(
    `update sets set
      set_number = $3, name = $4, theme = $5, year = $6, pieces = $7, quantity = $8,
      status = $9, condition = $10, purchase_price = $11, purchase_date = $12,
      location = $13, notes = $14, image_url = $15, barcode = $16, light_kits = $17, estimated_value = $18, value_source = $19, value_updated = $20, retail_price = $21, retail_source = $22,
      updated_at = datetime('now')
    where owner = $1 and id = $2`,
    [
      owner,
      id,
      next.setNumber,
      next.name,
      next.theme,
      next.year,
      next.pieces,
      next.quantity,
      next.status,
      next.condition,
      next.purchasePrice,
      next.purchaseDate,
      next.location,
      next.notes,
      next.imageUrl,
      next.barcode,
      next.lightKits,
      next.estimatedValue,
      next.valueSource,
      next.valueUpdated,
      next.retailPrice,
      next.retailSource,
    ],
  );
  const saved = await getSet(owner, id);
  if (saved) await rememberBarcode(owner, saved.barcode, saved.setNumber, saved.name);
  return saved;
}

export async function deleteSet(owner: string, id: string): Promise<boolean> {
  // Light kits belong to the set, not to this one row: hand them to another
  // row of the same set so deleting the Built row does not lose the count.
  const doomed = await getSet(owner, id);
  if (doomed && doomed.lightKits > 0) {
    const base = doomed.setNumber.replace(/-\d+$/, "");
    const others = await sql<{ id: string }>(
      `select id from sets where owner = $1 and id <> $2
         and (set_number = $3 or set_number = $4 or set_number = $5)
       order by case status when 'built' then 0 when 'unbuilt' then 1 else 2 end, created_at
       limit 1`,
      [owner, id, doomed.setNumber, base, `${base}-1`],
    );
    if (others[0]) {
      await sql("update sets set light_kits = light_kits + $3, updated_at = datetime('now') where owner = $1 and id = $2", [
        owner,
        others[0].id,
        doomed.lightKits,
      ]);
    }
  }
  await sql("delete from set_minifigs where owner = $1 and set_id = $2", [owner, id]);
  const rows = await sql<{ id: string }>("delete from sets where owner = $1 and id = $2 returning id", [owner, id]);
  return rows.length > 0;
}

// Undo for bulk scanning: take one copy away, deleting the row if it was the last.
export async function removeOneCopy(owner: string, id: string): Promise<boolean> {
  const current = await getSet(owner, id);
  if (!current) return false;
  if (current.quantity > 1) {
    await updateSet(owner, id, { quantity: current.quantity - 1 });
    return true;
  }
  return deleteSet(owner, id);
}

export async function findOwnedCopies(owner: string, setNumber: string, barcode = ""): Promise<CollectionSet[]> {
  const found = new Map<string, CollectionSet>();
  if (setNumber) {
    const base = setNumber.replace(/-\d+$/, "");
    const rows = await sql<SetRow>(
      `select ${LIST_COLUMNS} from sets
       where owner = $1 and (set_number = $2 or set_number = $3 or set_number = $4)
       order by updated_at desc`,
      [owner, setNumber, base, `${base}-1`],
    );
    for (const row of rows) found.set(row.id, mapSet(row));
  }
  if (barcode) {
    const variants = barcodeVariants(barcode);
    if (variants.length > 0) {
      const placeholders = variants.map((_, index) => `$${index + 2}`).join(", ");
      const rows = await sql<SetRow>(
        `select ${LIST_COLUMNS} from sets
         where owner = $1 and barcode <> '' and barcode in (${placeholders})
         order by updated_at desc`,
        [owner, ...variants],
      );
      for (const row of rows) found.set(row.id, mapSet(row));
    }
  }
  return [...found.values()];
}

export async function findByBarcode(owner: string, barcode: string): Promise<CollectionSet | null> {
  const variants = barcodeVariants(barcode);
  if (variants.length === 0) return null;
  const placeholders = variants.map((_, index) => `$${index + 2}`).join(", ");
  const rows = await sql<SetRow>(
    `select ${LIST_COLUMNS} from sets
     where owner = $1 and barcode <> '' and barcode in (${placeholders})
     order by updated_at desc
     limit 1`,
    [owner, ...variants],
  );
  return rows[0] ? mapSet(rows[0]) : null;
}

export async function findBySetNumber(owner: string, setNumber: string): Promise<CollectionSet | null> {
  const base = setNumber.replace(/-\d+$/, "");
  const rows = await sql<SetRow>(
    `select ${LIST_COLUMNS} from sets
     where owner = $1 and (set_number = $2 or set_number = $3 or set_number = $4)
     order by updated_at desc
     limit 1`,
    [owner, setNumber, base, `${base}-1`],
  );
  return rows[0] ? mapSet(rows[0]) : null;
}

export async function findUnbuiltMatch(
  owner: string,
  setNumber: string,
  barcode = "",
): Promise<CollectionSet | null> {
  if (barcode) {
    const byBarcode = await findByBarcode(owner, barcode);
    if (byBarcode?.status === "unbuilt") return byBarcode;
  }
  if (!setNumber) return null;
  const base = setNumber.replace(/-\d+$/, "");
  const rows = await sql<SetRow>(
    `select ${LIST_COLUMNS} from sets
     where owner = $1 and status = 'unbuilt'
       and (set_number = $2 or set_number = $3 or set_number = $4)
     order by updated_at desc
     limit 1`,
    [owner, setNumber, base, `${base}-1`],
  );
  return rows[0] ? mapSet(rows[0]) : null;
}

export async function findBuiltMatch(owner: string, setNumber: string): Promise<CollectionSet | null> {
  if (!setNumber) return null;
  const base = setNumber.replace(/-\d+$/, "");
  const rows = await sql<SetRow>(
    `select ${LIST_COLUMNS} from sets
     where owner = $1 and status = 'built'
       and (set_number = $2 or set_number = $3 or set_number = $4)
     order by updated_at desc
     limit 1`,
    [owner, setNumber, base, `${base}-1`],
  );
  return rows[0] ? mapSet(rows[0]) : null;
}

export async function moveUnbuiltToBuilt(owner: string, id: string): Promise<CollectionSet | null> {
  const current = await getSet(owner, id);
  if (!current || current.status !== "unbuilt") return null;

  if (current.quantity <= 1) {
    return updateSet(owner, id, { status: "built" });
  }

  await updateSet(owner, id, { quantity: current.quantity - 1 });
  const built = await findBuiltMatch(owner, current.setNumber);
  if (built) {
    return updateSet(owner, built.id, { quantity: built.quantity + 1 });
  }

  const created = await createSet(owner, {
    setNumber: current.setNumber,
    name: current.name,
    theme: current.theme,
    year: current.year,
    pieces: current.pieces,
    quantity: 1,
    status: "built",
    condition: current.condition,
    purchasePrice: current.purchasePrice,
    purchaseDate: current.purchaseDate,
    location: current.location,
    notes: current.notes,
    imageUrl: current.imageUrl,
    barcode: current.barcode,
  });
  await copyPhoto(owner, current.id, created.id);
  return getSet(owner, created.id);
}

export async function savePhoto(owner: string, id: string, mime: string, bytes: Buffer): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `update sets set photo_mime = $3, photo_data = $4, updated_at = datetime('now')
     where owner = $1 and id = $2 returning id`,
    [owner, id, mime, bytes],
  );
  return rows.length > 0;
}

export async function readPhoto(
  owner: string,
  id: string,
): Promise<{ mime: string; bytes: Buffer } | null> {
  const rows = await sql<{ photo_mime: string | null; photo_data: Buffer | Uint8Array | null }>(
    "select photo_mime, photo_data from sets where owner = $1 and id = $2",
    [owner, id],
  );
  const row = rows[0];
  if (!row?.photo_data || !row.photo_mime) return null;
  const bytes = Buffer.isBuffer(row.photo_data) ? row.photo_data : Buffer.from(row.photo_data);
  return { mime: row.photo_mime, bytes };
}

export async function clearPhoto(owner: string, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `update sets set photo_mime = null, photo_data = null, updated_at = datetime('now')
     where owner = $1 and id = $2 returning id`,
    [owner, id],
  );
  return rows.length > 0;
}

export async function duplicateSet(owner: string, id: string): Promise<CollectionSet | null> {
  const current = await getSet(owner, id);
  if (!current) return null;
  const copy = await createSet(owner, {
    setNumber: current.setNumber,
    name: `${current.name} (copy)`,
    theme: current.theme,
    year: current.year,
    pieces: current.pieces,
    quantity: current.quantity,
    status: current.status,
    condition: current.condition,
    purchasePrice: current.purchasePrice,
    purchaseDate: current.purchaseDate,
    location: current.location,
    notes: current.notes,
    imageUrl: current.imageUrl,
    barcode: current.barcode,
    lightKits: current.lightKits,
    estimatedValue: current.estimatedValue,
    valueSource: current.valueSource === "brickowl" ? "brickowl" : undefined,
    retailPrice: current.retailPrice,
    retailSource: current.retailSource === "brickset" ? "brickset" : undefined,
  });
  const photo = await readPhoto(owner, id);
  if (photo) await savePhoto(owner, copy.id, photo.mime, photo.bytes);
  return getSet(owner, copy.id);
}

export async function deleteSamples(owner: string): Promise<number> {
  const sampleIds = await sql<{ id: string }>("select id from sets where owner = $1 and is_sample = 1", [owner]);
  for (const row of sampleIds) {
    await sql("delete from set_minifigs where owner = $1 and set_id = $2", [owner, row.id]);
  }
  const rows = await sql<{ id: string }>("delete from sets where owner = $1 and is_sample = 1 returning id", [owner]);
  await sql("delete from minifigs where owner = $1 and is_sample = 1", [owner]);
  return rows.length;
}

export async function copyPhoto(owner: string, fromId: string, toId: string): Promise<void> {
  const photo = await readPhoto(owner, fromId);
  if (photo) await savePhoto(owner, toId, photo.mime, photo.bytes);
}
