import { listCollection } from "@/lib/collection";
import { toCsv } from "@/lib/csv";
import { requireOwner } from "@/lib/http";
import { listMinifigs } from "@/lib/minifigs";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const owner = requireOwner(request);
  const format = new URL(request.url).searchParams.get("format") === "json" ? "json" : "csv";
  const sets = await listCollection(owner);
  const minifigs = await listMinifigs(owner);

  if (format === "json") {
    return new Response(JSON.stringify({ sets, minifigs }, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": 'attachment; filename="brick-log.json"',
        "cache-control": "private, no-store",
      },
    });
  }

  const csv = toCsv([
    ["set_number", "name", "theme", "status", "quantity", "minifigures", "barcode", "light_kits", "estimated_value", "retail_price"],
    ...sets.map((set) => [
      set.setNumber,
      set.name,
      set.theme,
      set.status,
      set.quantity,
      set.minifigs.map((fig) => fig.name).join("; "),
      set.barcode,
      set.lightKits,
      set.estimatedValue ?? "",
      set.retailPrice ?? "",
    ]),
  ]);

  return new Response(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="brick-log.csv"',
      "cache-control": "private, no-store",
    },
  });
}
