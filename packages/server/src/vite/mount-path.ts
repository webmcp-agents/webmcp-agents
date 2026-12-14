/** Where a server file serves, from its path: the folders from `api/` on, without route-pattern segments. */
export function mountPathOf(entry: string): string {
  const segments = entry
    .replace(/\\/g, "/")
    .replace(/\.[cm]?[jt]sx?$/, "")
    .split("/")
    .filter((s) => s && s !== ".");
  const at = segments.lastIndexOf("api");
  if (at === -1) return "/api/agents";
  // `[...path]`, `[[...parts]]`, `index`, `route`: the file's own name says how it matches, not where
  const kept = segments.slice(at).filter((s) => !/^\[.*\]$/.test(s) && s !== "index" && s !== "route");
  return `/${kept.join("/")}`;
}
