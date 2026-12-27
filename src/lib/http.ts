const hits = globalThis as unknown as { rateHits?: Map<string, number[]> };

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function error(message: string, status = 400): Response {
  return json({ error: message }, status);
}

export function requireOwner(request: Request): string {
  void request;
  // Public household app: one shared collection for everyone with the link.
  return "household";
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "local";
}

export function rateLimit(request: Request, bucket: string, limit: number, windowMs: number): Response | null {
  hits.rateHits ??= new Map();
  const key = `${bucket}:${clientKey(request)}`;
  const now = Date.now();
  const recent = (hits.rateHits.get(key) ?? []).filter((stamp) => now - stamp < windowMs);
  if (recent.length >= limit) {
    return error("Too many requests. Wait a moment and try again.", 429);
  }
  recent.push(now);
  hits.rateHits.set(key, recent);
  return null;
}

export async function readJson(request: Request, maxBytes = 2_000_000): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > maxBytes) {
    throw new Error("Request is too large");
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    throw new Error("Request is too large");
  }
  if (text.trim() === "") return {};
  return JSON.parse(text) as unknown;
}
