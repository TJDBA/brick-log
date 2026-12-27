import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  return json({ name: "Family collection", shared: true });
}
