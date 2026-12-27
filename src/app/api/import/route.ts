import { attachCatalogMinifigs } from "@/lib/collection";
import { parseCsv } from "@/lib/csv";
import { error, json, rateLimit, readJson, requireOwner } from "@/lib/http";
import { IMPORT_FIELDS, suggestMapping, type ImportField } from "@/lib/import-map";
import { addSetMinifig } from "@/lib/minifigs";
import { normalizeImportedStatus } from "@/lib/scan-workflow";
import { createSet, findOwnedCopies, updateSet } from "@/lib/sets";
import { parseSetInput } from "@/lib/validate";

export const dynamic = "force-dynamic";

type Mapping = Record<string, ImportField | "">;

function rowsFromCsv(csv: string) {
  const rows = parseCsv(csv);
  if (rows.length < 2) throw new Error("CSV needs a header row and at least one set");
  const headers = rows[0]!.map((header) => header.trim() || "Column");
  return { headers, rows: rows.slice(1, 3001) };
}

function recordFromRow(headers: string[], row: string[], mapping: Mapping) {
  const record: Partial<Record<ImportField, string>> = {};
  headers.forEach((header, index) => {
    const field = mapping[header];
    if (field) record[field] = row[index]?.trim() ?? "";
  });
  return record;
}

export async function POST(request: Request) {
  const limited = rateLimit(request, "import", 10, 60_000);
  if (limited) return limited;
  const owner = requireOwner(request);
  try {
    const body = (await readJson(request, 1_500_000)) as {
      csv?: unknown;
      mapping?: unknown;
      duplicateMode?: unknown;
      preview?: unknown;
    };
    if (typeof body.csv !== "string") return error("Paste or upload a CSV file");
    const { headers, rows } = rowsFromCsv(body.csv);
    const mapping =
      typeof body.mapping === "object" && body.mapping !== null
        ? (body.mapping as Mapping)
        : suggestMapping(headers);

    if (body.preview === true) {
      return json({
        headers,
        mapping: { ...suggestMapping(headers), ...mapping },
        fields: IMPORT_FIELDS,
        preview: rows.slice(0, 5).map((row) => recordFromRow(headers, row, mapping)),
        rowCount: rows.length,
      });
    }

    const duplicateMode = body.duplicateMode === "merge" ? "merge" : "skip";
    let imported = 0;
    let skipped = 0;
    let merged = 0;

    for (const row of rows) {
      const record = recordFromRow(headers, row, mapping);
      if (!record.setNumber) {
        skipped += 1;
        continue;
      }
      const existing = await findOwnedCopies(owner, record.setNumber, record.barcode ?? "");
      if (existing.length > 0) {
        if (duplicateMode === "skip") {
          skipped += 1;
          continue;
        }
        const current = existing[0]!;
        await updateSet(owner, current.id, {
          quantity: current.quantity + (Number(record.quantity) || 1),
          name: current.name || record.name || current.setNumber,
          theme: current.theme || record.theme || "",
          barcode: current.barcode || record.barcode || "",
        });
        merged += 1;
        continue;
      }

      const created = await createSet(
        owner,
        parseSetInput({
          setNumber: record.setNumber,
          name: record.name || record.setNumber,
          theme: record.theme,
          quantity: record.quantity || 1,
          status: record.status ? normalizeImportedStatus(record.status) : "unbuilt",
          barcode: record.barcode,
        }),
      );
      if (record.minifigures) {
        const names = record.minifigures.split(/[;|,]/).map((name) => name.trim()).filter(Boolean);
        if (names.length === 1 && /^\d+$/.test(names[0]!)) {
          await attachCatalogMinifigs(owner, created);
        } else {
          for (const name of names.slice(0, 40)) {
            await addSetMinifig(owner, created.id, { name });
          }
        }
      } else {
        await attachCatalogMinifigs(owner, created);
      }
      imported += 1;
    }

    return json({ imported, skipped, merged });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not import sets");
  }
}
