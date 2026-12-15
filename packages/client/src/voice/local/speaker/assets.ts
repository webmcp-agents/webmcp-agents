/**
 * Where Supertonic 3's files are kept: the browser's Cache API, so the 398 MB download happens once per browser and a
 * returning visitor loads from disk (R-TTS-6). Ported from `tts-supertonic-demo` (`fetchCachedAsset`), with progress
 * read from the body as it arrives and an abort that stops the download.
 */
import { abortError } from "./codes";

/** Reports bytes read so far for one file. */
export type AssetProgress = (loaded: number) => void;

/** Reads the model's files, from the cache when they are there. */
export interface AssetStore {
  /** A file's bytes. Fetched and stored on first use; `onProgress` gets the bytes read so far. */
  bytes(path: string, onProgress?: AssetProgress, signal?: AbortSignal): Promise<ArrayBuffer>;
  /** A JSON file, parsed. */
  json<T>(path: string, signal?: AbortSignal): Promise<T>;
  /** Whether every one of `paths` is already in the cache (no download needed). False when there is no Cache API. */
  has(paths: readonly string[]): Promise<boolean>;
}

/** Options for {@link createAssetStore}. */
export interface AssetStoreOptions {
  /** Where the files are read from: a base URL their paths are appended to. */
  base: string;
  /** The Cache API cache that keeps them. Default `"web-agents:supertonic-3"`. */
  cacheName?: string;
  /** The fetch to use. Default the global `fetch`. */
  fetch?: typeof fetch;
  /** The cache storage. Default the global `caches`; `null` keeps nothing (every load downloads). */
  caches?: CacheStorage | null;
}

/** The cache Supertonic 3's files are kept in. */
export const SUPERTONIC_CACHE = "web-agents:supertonic-3";

/** Read a response body to the end, reporting progress and honouring `signal`. */
async function readBody(response: Response, onProgress?: AssetProgress, signal?: AbortSignal): Promise<ArrayBuffer> {
  if (!response.body) {
    const buffer = await response.arrayBuffer();
    onProgress?.(buffer.byteLength);
    return buffer;
  }
  const reader = response.body.getReader();
  const parts: Uint8Array[] = [];
  let loaded = 0;
  const onAbort = () => void reader.cancel().catch(() => {});
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    while (true) {
      if (signal?.aborted) throw abortError(signal);
      const { value, done } = await reader.read();
      if (signal?.aborted) throw abortError(signal);
      if (done) break;
      parts.push(value);
      loaded += value.byteLength;
      onProgress?.(loaded);
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
  const bytes = new Uint8Array(loaded);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.byteLength;
  }
  return bytes.buffer;
}

/**
 * Creates the store. A file is stored only once it has arrived whole, so a cancelled download leaves nothing half
 * written, and a later `has` is exact.
 */
export function createAssetStore(options: AssetStoreOptions): AssetStore {
  const base = options.base.replace(/\/+$/, "");
  const fetcher = options.fetch ?? ((input, init) => fetch(input, init));
  const storage = options.caches === undefined ? (typeof caches === "undefined" ? null : caches) : options.caches;
  const cacheName = options.cacheName ?? SUPERTONIC_CACHE;
  let opened: Promise<Cache | null> | undefined;
  const open = (): Promise<Cache | null> => (opened ??= storage ? storage.open(cacheName).catch(() => null) : Promise.resolve(null));
  const url = (path: string) => `${base}/${path.replace(/^\/+/, "")}`;

  const bytes = async (path: string, onProgress?: AssetProgress, signal?: AbortSignal): Promise<ArrayBuffer> => {
    if (signal?.aborted) throw abortError(signal);
    const cache = await open();
    const hit = await cache?.match(url(path)).catch(() => undefined);
    if (hit) return readBody(hit, onProgress, signal);
    const response = await fetcher(url(path), { signal });
    if (!response.ok) throw new Error(`Could not download ${path} (HTTP ${response.status}).`);
    const buffer = await readBody(response, onProgress, signal);
    if (cache) {
      const headers = { "content-type": response.headers.get("content-type") ?? "application/octet-stream" };
      // storing can fail (quota, private mode): the voice still plays, it just downloads again next visit
      await cache.put(url(path), new Response(buffer.slice(0), { headers })).catch(() => {});
    }
    return buffer;
  };

  return {
    bytes,
    async json<T>(path: string, signal?: AbortSignal) {
      return JSON.parse(new TextDecoder().decode(await bytes(path, undefined, signal))) as T;
    },
    async has(paths) {
      const cache = await open();
      if (!cache) return false;
      try {
        for (const path of paths) if (!(await cache.match(url(path)))) return false;
        return true;
      } catch {
        return false;
      }
    },
  };
}
