import type { SpeechChunk } from "../../src";
import { describe, expect, test } from "vitest";
import { createWorkerBackend, type LocalSpeechBackend, type WorkerLike } from "../../src/voice/local/speaker/backend";
import { createLocalSpeaker } from "../../src/voice/local/speaker/local-speaker";
import type { FromSpeakerWorker, ToSpeakerWorker } from "../../src/voice/local/speaker/protocol";

/** A stand-in worker: `crash` fires its error event at the first message; otherwise it answers every request. */
function fakeWorker(crash: boolean) {
  const messageListeners: ((event: MessageEvent<FromSpeakerWorker>) => void)[] = [];
  const errorListeners: ((event: ErrorEvent) => void)[] = [];
  const state = { terminated: false, posted: [] as ToSpeakerWorker[] };
  const reply = (data: FromSpeakerWorker) => {
    for (const listener of messageListeners) listener({ data } as MessageEvent<FromSpeakerWorker>);
  };
  const worker: WorkerLike = {
    postMessage(message) {
      state.posted.push(message);
      queueMicrotask(() => {
        if (crash) {
          for (const listener of errorListeners) listener({ message: "worker crashed" } as ErrorEvent);
          return;
        }
        if (message.type === "load") reply({ id: message.id, type: "ready", device: "wasm" });
        if (message.type === "speak") reply({ id: message.id, type: "audio", samples: new Float32Array([0.1]), sampleRate: 44_100 });
      });
    },
    addEventListener(type: "message" | "error", listener: never) {
      if (type === "message") messageListeners.push(listener);
      else errorListeners.push(listener);
    },
    terminate() {
      state.terminated = true;
    },
  };
  return { worker, state };
}

const noCache = { has: async () => true, bytes: async () => new Uint8Array(), json: async () => ({}) } as never;

describe("the on-device speaker after its worker fails", () => {
  test("the dead worker is terminated and dropped: the next request starts a fresh one and settles", async () => {
    const made: ReturnType<typeof fakeWorker>[] = [];
    const backend = createWorkerBackend({
      assets: noCache,
      worker: () => {
        const next = fakeWorker(made.length === 0);
        made.push(next);
        return next.worker;
      },
    });
    const request = { model: "supertonic-3" as const, text: "Hello.", language: "en", voice: "F2" as const };
    await expect(backend.synthesize(request, new AbortController().signal)).rejects.toMatchObject({
      message: "worker crashed",
      code: "speech_failed",
    });
    expect(made[0]!.state.terminated).toBe(true);

    // before the fix this posted to the dead worker and never settled
    const chunk = await backend.synthesize(request, new AbortController().signal);
    expect(chunk.samples).toEqual(new Float32Array([0.1]));
    expect(made).toHaveLength(2);
    expect(made[1]!.state.terminated).toBe(false);
    backend.dispose();
  });

  test("a failed synthesis makes the next press load the model again (a fresh worker has nothing loaded)", async () => {
    const loads: string[] = [];
    let failNext = true;
    const backend: LocalSpeechBackend = {
      cached: async () => true,
      async load(model) {
        loads.push(model);
        return { device: "wasm" };
      },
      async synthesize(request): Promise<SpeechChunk> {
        if (failNext) {
          failNext = false;
          throw Object.assign(new Error("worker crashed"), { code: "speech_failed" });
        }
        return { samples: new Float32Array([0.1]), sampleRate: 44_100, text: request.text };
      },
      dispose() {},
    };
    const speaker = createLocalSpeaker({ backend });
    const read = async () => {
      const out: SpeechChunk[] = [];
      for await (const chunk of speaker.speak({ text: "Hello.", language: "en", signal: new AbortController().signal })) out.push(chunk);
      return out;
    };
    await expect(read()).rejects.toThrow("worker crashed");
    expect(loads).toHaveLength(1);
    expect((await read()).map((c) => c.text)).toEqual(["Hello."]);
    expect(loads).toHaveLength(2);
  });
});
