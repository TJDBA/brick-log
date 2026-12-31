import { randomUUID } from "node:crypto";
import { sql } from "./db";
import type { CollectionMinifig, CollectionSet, FigCondition, FigStatus, MinifigInput, SetMinifig } from "./types";

const MAX_FIGS = 5000;

type FigRow = {
  id: string;
  fig_number: string;
  name: string;
  series: string;
  quantity: number | string;
  status: string;
  condition: string;
  image_url: string;
  is_sample: boolean | string | number;
  created_at: string | Date;
  updated_at: string | Date;
};

type SetFigRow = {
  id: string;
  set_id: string;
  fig_number: string;
  name: string;
  quantity: number | string;
  image_url: string;
};

function asNumber(value: number | string | null): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : 1;
}

function asBool(value: boolean | string | number): boolean {
  return value === true || value === "t" || value === "true" || value === 1 || value === "1";
}

function asIso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapFig(row: FigRow): CollectionMinifig {
  return {
    id: row.id,
    figNumber: row.fig_number,
    name: row.name,
    series: row.series,
    quantity: asNumber(row.quantity),
    status: row.status as FigStatus,
    condition: (row.condition === "new" ? "new" : "used") as FigCondition,
    imageUrl: row.image_url,
    isSample: asBool(row.is_sample),
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

function mapSetFig(row: SetFigRow): SetMinifig {
  return {
    id: row.id,
    figNumber: row.fig_number,
    name: row.name,
    quantity: asNumber(row.quantity),
    imageUrl: row.image_url,
  };
}

export async function listMinifigs(owner: string): Promise<CollectionMinifig[]> {
  const rows = await sql<FigRow>(
    `select id, fig_number, name, series, quantity, status, condition, image_url, is_sample, created_at, updated_at
     from minifigs where owner = $1 order by created_at desc`,
    [owner],
  );
  return rows.map(mapFig);
}

export async function getMinifig(owner: string, id: string): Promise<CollectionMinifig | null> {
  const rows = await sql<FigRow>(
    `select id, fig_number, name, series, quantity, status, condition, image_url, is_sample, created_at, updated_at
     from minifigs where owner = $1 and id = $2`,
    [owner, id],
  );
  return rows[0] ? mapFig(rows[0]) : null;
}

export async function createMinifig(owner: string, input: MinifigInput): Promise<CollectionMinifig> {
  const count = await sql<{ count: string | number }>("select count(*) as count from minifigs where owner = $1", [owner]);
  if (Number(count[0]?.count ?? 0) >= MAX_FIGS) throw new Error("Minifigure limit reached");
  const id = randomUUID();
  await sql(
    `insert into minifigs (id, owner, fig_number, name, series, quantity, status, image_url, is_sample, condition)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      id,
      owner,
      input.figNumber ?? "",
      input.name,
      input.series ?? "",
      input.quantity ?? 1,
      input.status ?? "owned",
      input.imageUrl ?? "",
      input.isSample === true,
      input.condition ?? "used",
    ],
  );
  const created = await getMinifig(owner, id);
  if (!created) throw new Error("Could not save minifigure");
  return created;
}

export async function updateMinifig(owner: string, id: string, input: Partial<MinifigInput>): Promise<CollectionMinifig | null> {
  const current = await getMinifig(owner, id);
  if (!current) return null;
  await sql(
    `update minifigs set
      fig_number = $3, name = $4, series = $5, quantity = $6, status = $7, image_url = $8, condition = $9, updated_at = datetime('now')
     where owner = $1 and id = $2`,
    [
      owner,
      id,
      input.figNumber ?? current.figNumber,
      input.name ?? current.name,
      input.series ?? current.series,
      input.quantity ?? current.quantity,
      input.status ?? current.status,
      input.imageUrl ?? current.imageUrl,
      input.condition ?? current.condition,
    ],
  );
  return getMinifig(owner, id);
}

export async function deleteMinifig(owner: string, id: string): Promise<boolean> {
  const rows = await sql<{ id: string }>("delete from minifigs where owner = $1 and id = $2 returning id", [owner, id]);
  return rows.length > 0;
}

export async function listSetMinifigs(owner: string, setId: string): Promise<SetMinifig[]> {
  const rows = await sql<SetFigRow>(
    `select id, set_id, fig_number, name, quantity, image_url
     from set_minifigs where owner = $1 and set_id = $2 order by name`,
    [owner, setId],
  );
  return rows.map(mapSetFig);
}

export async function attachMinifigsToSets(owner: string, sets: CollectionSet[]): Promise<CollectionSet[]> {
  if (sets.length === 0) return sets;
  const rows = await sql<SetFigRow>(
    `select id, set_id, fig_number, name, quantity, image_url from set_minifigs where owner = $1`,
    [owner],
  );
  const bySet = new Map<string, SetMinifig[]>();
  for (const row of rows) {
    const list = bySet.get(row.set_id) ?? [];
    list.push(mapSetFig(row));
    bySet.set(row.set_id, list);
  }
  return sets.map((set) => ({ ...set, minifigs: bySet.get(set.id) ?? [] }));
}

export async function addSetMinifig(
  owner: string,
  setId: string,
  input: { figNumber?: string; name: string; quantity?: number; imageUrl?: string },
): Promise<SetMinifig> {
  const id = randomUUID();
  await sql(
    `insert into set_minifigs (id, owner, set_id, fig_number, name, quantity, image_url)
     values ($1,$2,$3,$4,$5,$6,$7)`,
    [id, owner, setId, input.figNumber ?? "", input.name, input.quantity ?? 1, input.imageUrl ?? ""],
  );
  return {
    id,
    figNumber: input.figNumber ?? "",
    name: input.name,
    quantity: input.quantity ?? 1,
    imageUrl: input.imageUrl ?? "",
  };
}

export async function removeSetMinifig(owner: string, setId: string, figId: string): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    "delete from set_minifigs where owner = $1 and set_id = $2 and id = $3 returning id",
    [owner, setId, figId],
  );
  return rows.length > 0;
}

export async function replaceSetMinifigs(
  owner: string,
  setId: string,
  figs: Array<{ figNumber?: string; name: string; quantity?: number; imageUrl?: string }>,
): Promise<SetMinifig[]> {
  await sql("delete from set_minifigs where owner = $1 and set_id = $2", [owner, setId]);
  for (const fig of figs.slice(0, 80)) {
    if (!fig.name.trim()) continue;
    await addSetMinifig(owner, setId, fig);
  }
  return listSetMinifigs(owner, setId);
}
