/** Turn a root-absolute app path into a URL relative to the current page. */
export function appPath(path: string): string {
  if (!path || path.startsWith("./") || path.startsWith("../") || /^[a-z][a-z0-9+.-]*:/i.test(path)) {
    return path;
  }
  return `./${path.replace(/^\/+/, "")}`;
}
