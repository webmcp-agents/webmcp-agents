/**
 * The consent and download flow for any `VoiceResource` (R-STT-5): nothing is fetched until the person agrees in the
 * download card; a model already on the device loads without asking, worded as loading; cancel stops the download;
 * a failure offers a retry. Read-aloud and voice mode run their downloads through it as dictation does.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { AdapterStatus } from "@webmcp-agents/core/internal";
import type { VoiceResource } from "../voice-types";
import { selectedModel, useVoiceStatus } from "./resource";

/** The statuses the download card shows. */
export type VoiceDownloadStatus = Extract<AdapterStatus, { state: "needs-download" | "downloading" | "loading" | "error" }>;

/** What `ensure()` decided in the person's press. */
export type VoiceReadiness =
  /** Ready now: go on in the same gesture. */
  | "ready"
  /** Loading from the device, or a download already under way: go on once `whenReady()` resolves. */
  | "loading"
  /** The download card is shown: wait for the person's click. */
  | "offered"
  /** It cannot run here (`status` says why). */
  | "unavailable";

/** The flow's state and actions, for a voice control and its download card. */
export interface VoicePrepare {
  /** The resource's status now (`READY` without `status()`; undefined without a resource). */
  status: AdapterStatus | undefined;
  /** What the download card shows now, or null for no card. */
  card: VoiceDownloadStatus | null;
  /** The download's size, kept from `needs-download` so progress reads "38 MB of 77 MB". */
  bytes: number | undefined;
  /**
   * Called in the person's press. Ready: `"ready"`. Not on the device: shows the card (`"offered"`), fetches nothing.
   * On the device, or already loading: starts loading at once (`"loading"`, no question asked).
   */
  ensure(): VoiceReadiness;
  /** Resolves once the resource is ready (after `ensure()` said `"loading"`, or the card's download); rejects on failure or cancel. */
  whenReady(): Promise<void>;
  /** The card's Download or Retry: start `prepare()`. */
  start(): void;
  /** The card's Cancel: abort the download (the status returns to what it was) and hide the card. */
  cancel(): void;
}

/** Whether the selected model is already on the device (then loading needs no consent). */
const onDevice = (resource: VoiceResource): boolean => selectedModel(resource)?.cached === true;

/**
 * The download flow of `resource`, for one control. Generic: a transcriber, a speaker or a voice engine.
 *
 * @example
 * const prep = useVoicePrepare(transcriber);
 * // in the press: if (prep.ensure() === "offered") return;  // the card asks
 * {prep.card && <DownloadCard status={prep.card} bytes={prep.bytes} onDownload={prep.start} onCancel={prep.cancel} />}
 */
export function useVoicePrepare(resource: VoiceResource | undefined): VoicePrepare {
  const status = useVoiceStatus(resource);
  const [offered, setOffered] = useState(false);
  const bytes = useRef<number | undefined>(undefined);
  if (status?.state === "needs-download" && status.bytes) bytes.current = status.bytes;
  const running = useRef<{ promise: Promise<void>; controller: AbortController } | null>(null);
  const [, rerender] = useState(0);

  const run = useCallback((): Promise<void> => {
    if (!resource?.prepare) return Promise.resolve();
    if (running.current) return running.current.promise;
    const controller = new AbortController();
    const promise = resource.prepare(controller.signal).finally(() => {
      if (running.current?.promise === promise) running.current = null;
      rerender((n) => n + 1);
    });
    promise.catch(() => {}); // read by whoever awaits it; a failure shows in the card
    running.current = { promise, controller };
    return promise;
  }, [resource]);

  // a resource that became ready (or another one) needs no card
  useEffect(() => {
    if (status?.state === "ready") setOffered(false);
  }, [status?.state]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: another resource (or leaving) aborts the running download
  useEffect(
    () => () => {
      running.current?.controller.abort();
      running.current = null;
    },
    [resource],
  );

  const ensure = useCallback((): VoiceReadiness => {
    if (!resource) return "unavailable";
    const now = resource.status?.() ?? { state: "ready" };
    switch (now.state) {
      case "ready":
        return "ready";
      case "unavailable":
        return "unavailable";
      case "downloading":
        setOffered(true);
        void run();
        return "loading";
      case "loading":
        void run();
        return "loading";
      case "needs-download":
        if (onDevice(resource)) {
          void run();
          return "loading";
        }
        setOffered(true);
        return "offered";
      case "error":
        setOffered(true);
        return "offered";
    }
  }, [resource, run]);

  const whenReady = useCallback((): Promise<void> => {
    const now = resource?.status?.() ?? { state: "ready" };
    if (now.state === "ready") return Promise.resolve();
    return run();
  }, [resource, run]);

  const start = useCallback(() => {
    setOffered(true);
    void run();
  }, [run]);

  const cancel = useCallback(() => {
    running.current?.controller.abort();
    running.current = null;
    setOffered(false);
  }, []);

  const card: VoiceDownloadStatus | null =
    offered &&
    status &&
    (status.state === "needs-download" || status.state === "downloading" || status.state === "loading" || status.state === "error")
      ? status
      : null;
  return { status, card, bytes: bytes.current, ensure, whenReady, start, cancel };
}
