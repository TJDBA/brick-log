export function normalizeBasePath(value) {
  const raw = (value ?? "").trim();
  if (!raw || raw === "/") return "";
  const withSlash = raw.startsWith("/") ? raw : `/${raw}`;
  const trimmed = withSlash.replace(/\/+$/, "");
  if (!/^\/[A-Za-z0-9._~/-]+$/.test(trimmed) || trimmed.includes("//") || trimmed.includes("..")) {
    throw new Error(`BASE_PATH must look like /lego or /app, got ${value}`);
  }
  return trimmed;
}

export function stripBasePath(pathname, basePath) {
  if (!basePath) return pathname || "/";
  if (pathname === basePath || pathname === `${basePath}/`) return "/";
  if (pathname.startsWith(`${basePath}/`)) return pathname.slice(basePath.length) || "/";
  return pathname || "/";
}
