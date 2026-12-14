import { expect, test } from "vitest";
import { getEndpointInfo } from "../src/cloud/agent-server";

/** A fetch that answers by URL and records what it was asked. */
function server(routes: Record<string, () => Response>) {
  const asked: string[] = [];
  const fetcher = async (url: string) => {
    asked.push(url);
    return routes[url]?.() ?? new Response(null, { status: 404 });
  };
  return { fetcher, asked };
}

const manifest = {
  version: 1,
  transcription: { enabled: true, maxDurationMs: 60_000 },
  speech: { enabled: false },
  realtime: { enabled: true, provider: "openai" },
};

test("an old endpoint's GET is used as it answers", async () => {
  const { fetcher, asked } = server({ "/api/transcribe": () => Response.json({ enabled: true, model: "x" }) });
  const res = await getEndpointInfo(fetcher, "/api/transcribe", {});
  expect(await res.json()).toEqual({ enabled: true, model: "x" });
  expect(asked).toEqual(["/api/transcribe"]);
});

test("an agent server's voice route (405 on GET) is read from the manifest at the parent path", async () => {
  const { fetcher, asked } = server({
    "/api/agents/transcribe": () => new Response(null, { status: 405 }),
    "/api/agents/speech?x=1": () => new Response(null, { status: 405 }),
    "/api/agents": () => Response.json(manifest),
  });
  expect(await (await getEndpointInfo(fetcher, "/api/agents/transcribe", {})).json()).toEqual({ enabled: true, maxDurationMs: 60_000 });
  expect(await (await getEndpointInfo(fetcher, "/api/agents/speech?x=1", {})).json()).toEqual({ enabled: false });
  expect(asked).toEqual(["/api/agents/transcribe", "/api/agents", "/api/agents/speech?x=1", "/api/agents"]);
});

test("a 405 elsewhere is left as it is", async () => {
  const { fetcher } = server({ "/api/voice": () => new Response(null, { status: 405 }) });
  expect((await getEndpointInfo(fetcher, "/api/voice", {})).status).toBe(405);
});
