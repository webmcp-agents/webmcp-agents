/**
 * `toNodeHandler` (task 1.14, D16, R-SRV-6): the agent server in Express and Fastify through the shared Node bridge,
 * responses streamed chunk by chunk, and a body a framework's JSON parser already read.
 */
import type { AddressInfo } from "node:net";
import { mockTranscriptionModel, transcriptionRequest } from "@webmcp-agents/testing/chat";
import { chatRequest, mockModel, readChatStream, text } from "@webmcp-agents/testing/server";
import express from "express";
import Fastify from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { defineWebAgent } from "../src/agent";
import { createWebMCPAgentServer } from "../src/server/agent-server";
import { type NodeHandler, toNodeHandler } from "../src/server/node-bridge";

const shopper = defineWebAgent({ id: "shopper", instructions: "Shop.", tools: ["add_to_cart"] });

const agentServer = (extra: Parameters<typeof createWebMCPAgentServer>[0] = {}) =>
  createWebMCPAgentServer({
    agents: [shopper],
    models: { fast: mockModel([text("Hello from the server.")]) },
    voice: { transcription: { model: mockTranscriptionModel(["Add two mugs."]) } },
    session: false,
    env: {},
    ...extra,
  });

const closers: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const close of closers.splice(0)) await close();
});

/** An Express app on a free port; `setup` mounts what the test needs. */
async function expressApp(setup: (app: express.Express) => void): Promise<string> {
  const app = express();
  setup(app);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  closers.push(() => new Promise((resolve) => server.close(resolve)));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** A request from the test to `url`, as the page would send it: the server's own origin. */
const asPage = (req: Request, base: string): Promise<Response> => {
  const url = new URL(req.url);
  const headers = new Headers(req.headers);
  headers.set("origin", base);
  return fetch(`${base}${url.pathname}${url.search}`, { method: req.method, headers, body: req.body, duplex: "half" } as RequestInit);
};

describe("Express", () => {
  it("serves every route under the mount: the manifest, a chat step, a transcription", async () => {
    const base = await expressApp((app) => app.use("/api/agents", toNodeHandler(agentServer())));
    const manifest = await fetch(`${base}/api/agents`);
    expect(manifest.status).toBe(200);
    expect(((await manifest.json()) as { agents: string[] }).agents).toEqual(["shopper"]);

    const chat = await readChatStream(
      await asPage(chatRequest({ messages: ["hi"], agent: "shopper" }, { url: "http://x/api/agents/chat" }), base),
    );
    expect(
      chat
        .filter((p) => p.type === "text-delta")
        .map((p) => (p as { delta: string }).delta)
        .join(""),
    ).toBe("Hello from the server.");

    const said = await asPage(transcriptionRequest({ url: "http://x/api/agents/transcribe" }), base);
    expect(await said.json()).toMatchObject({ text: "Add two mugs." });
    expect((await fetch(`${base}/api/agents/chat`)).status).toBe(405);
  });

  it("reads a body express.json() already parsed, and leaves a body it skipped (audio) to the stream", async () => {
    const base = await expressApp((app) => {
      app.use(express.json());
      app.use("/api/agents", toNodeHandler(agentServer()));
    });
    const res = await asPage(chatRequest({ messages: ["hi"], agent: "shopper" }, { url: "http://x/api/agents/chat" }), base);
    expect(res.status).toBe(200);
    expect((await readChatStream(res)).some((p) => p.type === "text-delta")).toBe(true);
    const said = await asPage(transcriptionRequest({ url: "http://x/api/agents/transcribe" }), base);
    expect(await said.json()).toMatchObject({ text: "Add two mugs." });
  });

  it("passes the session cookie both ways", async () => {
    const base = await expressApp((app) => app.use("/api/agents", toNodeHandler(agentServer({ session: { secret: "s".repeat(32) } }))));
    const cookie = (await fetch(`${base}/api/agents`)).headers.get("set-cookie");
    expect(cookie).toMatch(/Path=\/api\/agents/);
    const chat = chatRequest(
      { messages: ["hi"], agent: "shopper" },
      { url: "http://x/api/agents/chat", headers: { cookie: cookie!.split(";")[0]! } },
    );
    expect((await asPage(chat, base)).status).toBe(200);
  });

  it("streams a response chunk by chunk: the first arrives before the second is produced", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const enc = new TextEncoder();
    const streaming = async () =>
      new Response(
        new ReadableStream({
          async start(c) {
            c.enqueue(enc.encode("data: one\n\n"));
            await gate; // never released unless the client already read the first chunk
            c.enqueue(enc.encode("data: two\n\n"));
            c.close();
          },
        }),
        { headers: { "content-type": "text/event-stream" } },
      );
    const base = await expressApp((app) => app.use("/stream", toNodeHandler(streaming)));
    const reader = (await fetch(`${base}/stream`)).body!.getReader();
    const first = new TextDecoder().decode((await reader.read()).value);
    expect(first).toBe("data: one\n\n");
    release();
    let rest = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      rest += new TextDecoder().decode(value);
    }
    expect(rest).toBe("data: two\n\n");
  });
});

describe("Fastify", () => {
  it("serves the server after reply.hijack(), and Fastify writes nothing of its own", async () => {
    const node: NodeHandler = toNodeHandler(agentServer());
    const app = Fastify();
    const errors: unknown[] = [];
    app.addHook("onError", async (_req, _reply, err) => void errors.push(err));
    await app.register(async (scope) => {
      // the raw stream left as it came: the server reads every body itself (JSON and audio)
      scope.removeAllContentTypeParsers();
      scope.addContentTypeParser("*", (_req, _payload, done) => done(null));
      const route = async (req: { raw: Parameters<NodeHandler>[0] }, reply: { hijack(): void; raw: Parameters<NodeHandler>[1] }) => {
        reply.hijack();
        await node(req.raw, reply.raw);
      };
      scope.all("/api/agents", route);
      scope.all("/api/agents/*", route);
    });
    await app.listen({ port: 0, host: "127.0.0.1" });
    closers.push(() => app.close());
    const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;

    const manifest = await fetch(`${base}/api/agents`);
    expect(((await manifest.json()) as { version: number }).version).toBe(1);
    const res = await asPage(chatRequest({ messages: ["hi"], agent: "shopper" }, { url: "http://x/api/agents/chat" }), base);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect((await readChatStream(res)).some((p) => p.type === "text-delta")).toBe(true);
    const said = await asPage(transcriptionRequest({ url: "http://x/api/agents/transcribe" }), base);
    expect(await said.json()).toMatchObject({ text: "Add two mugs." });
    expect(errors).toEqual([]);
  });
});
