/**
 * The catalog's URL rule (D15, R-UI-9): a link or an image is used only when its URL is `http:`, `https:` or a path on
 * this origin. Anything else (`javascript:`, `data:`, `vbscript:`, `blob:`, a protocol-relative `//host`) is dropped,
 * and the component renders without the link or the image.
 */

/** A URL a component may use: where it goes, and whether it leaves this origin (then it opens in a new tab). */
export interface SafeUrl {
  href: string;
  external: boolean;
}

/**
 * `raw` parsed against the page's origin, or `undefined` when it may not be used. A same-origin path comes back as a
 * path; an absolute `http(s)` URL as is.
 *
 * @remarks Reference: a building block for a custom UI or integration, not the documented path.
 */
export function safeUrl(raw: unknown): SafeUrl | undefined {
  if (typeof raw !== "string") return undefined;
  const text = raw.trim();
  if (!text || text.length > 2048) return undefined;
  const origin = typeof location === "undefined" ? "http://localhost" : location.origin;
  let url: URL;
  try {
    url = new URL(text, origin);
  } catch {
    return undefined;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
  if (url.username || url.password) return undefined;
  const external = url.origin !== origin;
  // a relative URL only when it really is a path here: "//evil.example" resolves to another origin
  return { href: external ? url.href : url.pathname + url.search + url.hash, external };
}

/** The attributes of a link to `url`: an external one opens in a new tab and gets no reference to this page. */
export function linkProps(url: SafeUrl): { href: string; target?: "_blank"; rel?: string } {
  return url.external ? { href: url.href, target: "_blank", rel: "noopener noreferrer" } : { href: url.href };
}
