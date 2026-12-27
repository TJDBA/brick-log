import type { CollectionSet, ScanKind, SetStatus } from "./types";

export function defaultStatusForScan(kind: ScanKind): SetStatus {
  return kind === "qr" ? "built" : "unbuilt";
}

export function shouldPromptMoveToBuilt(kind: ScanKind, unbuiltMatch: CollectionSet | null): boolean {
  return kind === "qr" && unbuiltMatch !== null && unbuiltMatch.status === "unbuilt";
}

export function normalizeImportedStatus(value: string): SetStatus {
  const key = value.trim().toLowerCase().replace(/[_-]+/g, " ");
  if (["built", "build", "completed"].includes(key)) return "built";
  if (["wishlist", "wish", "wanted", "want"].includes(key)) return "wishlist";
  if (["sold", "gone"].includes(key)) return "sold";
  if (["unbuilt", "in box", "inbox", "backlog", "sealed", "owned"].includes(key)) return "unbuilt";
  return "unbuilt";
}
