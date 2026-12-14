/**
 * Sealed values (D10, R-STOOL-5, R-STOOL-9): what a server tool answered, or the input a `confirm: true` call waits
 * with, handed to the browser so the server keeps no conversation, but encrypted and signed so the browser can neither
 * read nor change it.
 *
 *   sealed = "v1." + kid + "." + base64url(iv) + "." + base64url(AES-GCM(key, utf8(value), aad))
 *
 * `key` is HKDF-SHA-256 over the session secret (info `webmcp-agents/sealed/v1`); `kid` is the first 8 bytes of an
 * HMAC (a second HKDF key) over the session id, so the server tells "sealed for another session, or under an old
 * secret" (the result is no longer available) from "sealed for this session and edited" (400) without a store. `aad`
 * binds the value to the session, the call, the tool and what it is (a result or a waiting input), and covers `kid`:
 * GCM's tag is the signature, so any edited byte fails to open. WebCrypto only: it runs on every runtime.
 */

/** The version prefix of every sealed value. */
const VERSION = "v1";
const ENC_INFO = "webmcp-agents/sealed/v1";
const KID_INFO = "webmcp-agents/sealed/v1/kid";
/** Bytes of the session fingerprint in front of the ciphertext. */
const KID_BYTES = 8;
const IV_BYTES = 12;

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

const base64url = (bytes: Uint8Array): string => {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const fromBase64url = (text: string): Uint8Array<ArrayBuffer> | undefined => {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return undefined;
  try {
    const bin = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return undefined;
  }
};

/** What a sealed value is bound to. */
export interface SealBinding {
  /** The visitor's session id (`-` with sessions off). */
  session: string;
  /** The tool call's id. */
  call: string;
  /** The server tool's id. */
  tool: string;
  /** A tool's result, or the input a `confirm: true` call waits with: one never opens as the other. */
  purpose: "result" | "input";
}

/** Why a sealed value did not open. */
export type OpenFailure =
  /** Sealed for this session and this secret, and changed since: the request is refused (400). */
  | "tampered"
  /** Sealed for another session or under another secret (or not a sealed value at all): no longer available. */
  | "foreign";

/** Seals and opens values with one secret. */
export interface Sealer {
  /** `value` sealed to `binding`. */
  seal(value: string, binding: SealBinding): Promise<string>;
  /** The value `sealed` holds, when it was sealed by this secret to `binding`. */
  open(sealed: string, binding: SealBinding): Promise<{ ok: true; value: string } | { ok: false; reason: OpenFailure }>;
}

const aadOf = (kid: string, b: SealBinding): Uint8Array<ArrayBuffer> =>
  encoder.encode([VERSION, kid, b.purpose, b.session, b.call, b.tool].map((s) => `${s.length}:${s}`).join("|"));

/** A sealer over `secret` (the session secret: at least 32 characters in production, random per process in dev). */
export function createSealer(secret: string): Sealer {
  const material = crypto.subtle.importKey("raw", encoder.encode(secret), "HKDF", false, ["deriveKey"]);
  const derive = (info: string, algorithm: AesKeyGenParams | HmacKeyGenParams, usages: KeyUsage[]) =>
    material.then((base) =>
      crypto.subtle.deriveKey(
        { name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: encoder.encode(info) },
        base,
        algorithm,
        false,
        usages,
      ),
    );
  const aes = derive(ENC_INFO, { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]);
  const hmac = derive(KID_INFO, { name: "HMAC", hash: "SHA-256", length: 256 }, ["sign"]);
  const kidOf = async (session: string): Promise<string> =>
    base64url(new Uint8Array(await crypto.subtle.sign("HMAC", await hmac, encoder.encode(session))).slice(0, KID_BYTES));

  return {
    async seal(value, binding) {
      const kid = await kidOf(binding.session);
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const data = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv, additionalData: aadOf(kid, binding) },
        await aes,
        encoder.encode(value),
      );
      return `${VERSION}.${kid}.${base64url(iv)}.${base64url(new Uint8Array(data))}`;
    },
    async open(sealed, binding) {
      const parts = typeof sealed === "string" ? sealed.split(".") : [];
      if (parts.length !== 4 || parts[0] !== VERSION) return { ok: false, reason: "foreign" };
      const [, kid, ivText, dataText] = parts as [string, string, string, string];
      // another session or another secret: nothing to open, and nothing the visitor did wrong
      if (kid !== (await kidOf(binding.session))) return { ok: false, reason: "foreign" };
      const iv = fromBase64url(ivText);
      const data = fromBase64url(dataText);
      if (!iv || iv.length !== IV_BYTES || !data) return { ok: false, reason: "tampered" };
      try {
        const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: aadOf(kid, binding) }, await aes, data);
        return { ok: true, value: decoder.decode(plain) };
      } catch {
        return { ok: false, reason: "tampered" };
      }
    },
  };
}

/** A random secret for a server without one (development: sealed values then last as long as the process). */
export const randomSecret = (): string => base64url(crypto.getRandomValues(new Uint8Array(32)));
