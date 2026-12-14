/**
 * The cascade as one `VoiceResource`: its transcriber and its speaker read as a single status, one consent offer for
 * everything either would download (R-VOICE-12), one `prepare` that fetches them in turn, one language for both.
 */
import type { AdapterStatus, ModelChoice } from "@webmcp-agents/core/internal";
import type { Speaker, Transcriber, VoiceResource } from "../../chat/voice-types";

const READY: AdapterStatus = Object.freeze({ state: "ready" }) as AdapterStatus;

/** A piece's status (`ready` when it has none). */
export const statusOf = (piece: VoiceResource): AdapterStatus => piece.status?.() ?? READY;

/**
 * The two pieces' statuses as one, worst first: `unavailable` (the piece's reason and code), `error`, `needs-download`
 * (the sum of what both still need, and every note), `downloading` (the mean progress of what is downloading),
 * `loading`, `ready`.
 */
export function combineStatus(statuses: readonly AdapterStatus[]): AdapterStatus {
  const unavailable = statuses.find((s) => s.state === "unavailable");
  if (unavailable) return unavailable;
  const error = statuses.find((s) => s.state === "error");
  if (error) return error;
  const needs = statuses.filter((s): s is Extract<AdapterStatus, { state: "needs-download" }> => s.state === "needs-download");
  if (needs.length) {
    const bytes = needs.reduce((sum, s) => sum + (s.bytes ?? 0), 0);
    const note = needs
      .map((s) => s.note)
      .filter(Boolean)
      .join(" ");
    return { state: "needs-download", ...(bytes > 0 && { bytes }), ...(note && { note }) };
  }
  const downloading = statuses.filter((s): s is Extract<AdapterStatus, { state: "downloading" }> => s.state === "downloading");
  if (downloading.length)
    return { state: "downloading", progress: downloading.reduce((sum, s) => sum + s.progress, 0) / downloading.length };
  const loading = statuses.find((s) => s.state === "loading");
  if (loading) return loading;
  return READY;
}

/**
 * What a piece would download, for the consent offer: its selected model when it lists models (with that model's
 * size), else one entry with the size its `needs-download` status gives. Nothing for a piece that is ready, loading
 * from the device, or cannot run.
 */
export function downloadOf(piece: Transcriber | Speaker, fallbackLabel: string): ModelChoice | undefined {
  const status = statusOf(piece);
  if (status.state !== "needs-download" && status.state !== "downloading" && status.state !== "error") return undefined;
  const selected = piece.models?.().find((m) => m.selected);
  if (selected?.cached) return undefined;
  if (selected) return { ...selected, ...(status.state === "needs-download" && status.bytes && { bytes: status.bytes }) };
  return {
    id: piece.id,
    label: piece.label ?? fallbackLabel,
    brief: "",
    ...(status.state === "needs-download" && status.bytes && { bytes: status.bytes }),
    cached: false,
  };
}

/**
 * A piece that reports `needs-download` but whose selected model is already on the device: it loads without a
 * download, so it needs no consent and adds nothing to the offer (R-VOICE-12).
 */
export const loadsFromDevice = (piece: VoiceResource): boolean =>
  statusOf(piece).state === "needs-download" && piece.models?.().find((m) => m.selected)?.cached === true;

/**
 * The cascade's status: the pieces' combined, without the ones that only load from the device. When those are all
 * that is left, `needs-download` with no size: with the cascade's `models()` saying `cached`, the chat loads it in the
 * press without asking, as dictation and read-aloud do.
 */
export function cascadeStatus(pieces: readonly VoiceResource[]): AdapterStatus {
  const fromDevice = pieces.filter(loadsFromDevice);
  const combined = combineStatus(pieces.filter((p) => !fromDevice.includes(p)).map(statusOf));
  return combined.state === "ready" && fromDevice.length ? { state: "needs-download" } : combined;
}

/** A status that stays the same object while its content does not change (`useSyncExternalStore`). */
export function stableStatus(read: () => AdapterStatus): () => AdapterStatus {
  let last: AdapterStatus = READY;
  let key = JSON.stringify(READY);
  return () => {
    const next = read();
    const nextKey = JSON.stringify(next);
    if (nextKey !== key) {
      key = nextKey;
      last = next;
    }
    return last;
  };
}
