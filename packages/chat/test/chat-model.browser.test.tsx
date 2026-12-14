/**
 * A chat's model (tasks 2.2 to 2.4, R-CMODEL-2, R-CMODEL-3, R-CMODEL-5, R-CMODEL-6, R-MAN-2, R-MAN-4, R-ACC-3): `model`
 * names a server model and the chat talks to the provider's `{endpoint}/chat` itself; a list is a switcher; `llm` runs
 * on the device, alone or beside `model`; the three page checks (a name the server does not define, a challenge the
 * page does not answer, a manifest that cannot be read); `adapter` / `adapters` still work and warn. The agent server
 * runs in the page behind a `fetch` stub (sessions off: Chromium drops cookies from a scripted Response).
 */
import { DEPRECATIONS_ON, resetDeprecations } from "@webmcp-agents/core/agent-server";
import { WebAgentsProvider } from "@webmcp-agents/react";
import { cleanupFixtures, modelContext, until } from "@webmcp-agents/testing";
import { mockAdapter, text as say } from "@webmcp-agents/testing/chat";
import { mockModel, text } from "@webmcp-agents/testing/server";
import type { ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";
import { render } from "vitest-browser-react";
import "../src/styles/chat.css";
import { defineWebAgent } from "../src/agent";
import { AgentChat, type AgentChatProps } from "../src/components/AgentChat";
import { en } from "../src/customize/en";
import { createWebMCPAgentServer } from "../src/server/agent-server";
import { useWebAgent } from "../src/session/use-web-agent";

const host = () => document.querySelector<HTMLElement>(".wa-chat")!;
const q = <T extends Element = HTMLElement>(sel: string) => host().querySelector<T>(sel);
const options = () => [...host().querySelectorAll<HTMLElement>('[data-wa-part="adapterOption"]')];
const reply = () => q('[data-role="assistant"] [data-wa-part=bubble]')?.textContent ?? "";

const shopper = defineWebAgent({ id: "shopper", instructions: "Shop." });

/** An agent server in the page under `base`, every request recorded with the model name it carried. */
function serve({ base = "/api/agents", challenge, down }: { base?: string; challenge?: boolean; down?: boolean } = {}) {
  const server = createWebMCPAgentServer({
    agents: [shopper],
    models: { fast: mockModel([text("Fast answer.")]), smart: mockModel([text("Smart answer.")]) },
    // the challenge only shows in the manifest here: sessions themselves need cookies (Node tests cover them)
    session: challenge ? { secret: "s".repeat(32), challenge: { public: { siteKey: "k" }, verify: () => true } } : false,
    env: {},
  });
  const seen: string[] = [];
  const models: unknown[] = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init = {}) => {
    const url = new URL(String(input), location.origin);
    if (url.origin !== location.origin || url.pathname.startsWith("/@") || url.pathname.includes(".")) return real(input, init);
    const req = new Request(url, init);
    seen.push(`${req.method} ${url.pathname}`);
    if (down) throw new TypeError("Failed to fetch");
    if (req.method === "POST" && url.pathname.endsWith("/chat")) models.push((await req.clone().json()).model);
    if (!url.pathname.startsWith(base)) return Response.json({ error: "not_found" }, { status: 404 });
    return server.fetch(req);
  });
  return { seen, models };
}

function Page({ children, endpoint }: { children: ReactNode; endpoint?: string }) {
  return (
    <WebAgentsProvider visuals={false} devtools={false} endpoint={endpoint}>
      {children}
    </WebAgentsProvider>
  );
}

const chat = (props: AgentChatProps = {}, endpoint?: string) => (
  <Page endpoint={endpoint}>
    <AgentChat agent={shopper} defaultOpen storageKey={false} {...props} />
  </Page>
);

let runner!: ReturnType<typeof useWebAgent>;
function Runner() {
  runner = useWebAgent(shopper, { model: "smart" });
  return null;
}

async function send(message: string): Promise<void> {
  const input = q<HTMLTextAreaElement>("textarea")!;
  await until(() => !input.readOnly, 3000, "the composer to accept text");
  await userEvent.type(input, `${message}{Enter}`);
}

describe("<AgentChat model>", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    vi.restoreAllMocks();
    cleanupFixtures();
    sessionStorage.clear();
    localStorage.removeItem("web-agents:chat:adapter");
  });

  it("without `model`, uses the server's default and shows no switcher", async () => {
    const net = serve();
    const screen = await render(chat());
    await send("Hi");
    await until(() => reply() === "Fast answer.", 3000, "the default model's answer");
    expect(options()).toHaveLength(0);
    expect(net.models).toEqual([undefined]);
    expect(net.seen).toEqual(["GET /api/agents", "POST /api/agents/chat"]);
    await screen.unmount();
  });

  it("with one name, every request carries it, and only the provider's manifest is read", async () => {
    const net = serve();
    const screen = await render(chat({ model: "smart" }));
    await send("Hi");
    await until(() => reply() === "Smart answer.", 3000, "the named model's answer");
    expect(net.models).toEqual(["smart"]);
    expect(net.seen).toEqual(["GET /api/agents", "POST /api/agents/chat"]);
    expect(options()).toHaveLength(0);
    await screen.unmount();
  });

  it("with a list, shows a switcher whose first name is selected, and sends the one selected", async () => {
    const net = serve();
    const screen = await render(chat({ model: ["fast", "smart"] }));
    await until(() => options().length === 2, 3000, "the switcher");
    expect(options().map((o) => o.textContent)).toEqual(["fast", "smart"]);
    expect(options()[0]!.querySelector<HTMLInputElement>("input")!.checked).toBe(true);
    await userEvent.click(options()[1]!, { force: true });
    await send("Hi");
    await until(() => reply() === "Smart answer.", 3000, "the selected model's answer");
    expect(net.models).toEqual(["smart"]);
    await screen.unmount();
  });

  it("derives every request from the provider's `endpoint`", async () => {
    const net = serve({ base: "/agents" });
    const screen = await render(chat({ model: "fast" }, "/agents"));
    await send("Hi");
    await until(() => reply() === "Fast answer.", 3000, "the answer");
    expect(net.seen).toEqual(["GET /agents", "POST /agents/chat"]);
    await screen.unmount();
  });

  it("useWebAgent({ model }) carries the name", async () => {
    const net = serve();
    const screen = await render(
      <Page>
        <Runner />
      </Page>,
    );
    const result = await runner.invoke("Hi");
    expect(result?.text).toBe("Smart answer.");
    expect(net.models).toEqual(["smart"]);
    await screen.unmount();
  });
});

describe("the page checks", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    vi.restoreAllMocks();
    cleanupFixtures();
    sessionStorage.clear();
  });

  it("a name the server does not define: the error shows, sending is off, the console lists the server's names", async () => {
    const net = serve();
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const screen = await render(chat({ model: "smrt" }));
    await until(() => host().textContent!.includes(en.errors.unknown_model), 3000, "the error");
    expect(q<HTMLTextAreaElement>("textarea")!.readOnly).toBe(true);
    expect(error).toHaveBeenCalledWith(
      '[webmcp-agents] The server has no model named "smrt". Its models: fast, smart. Sending is off until model names one of them.',
    );
    expect(net.seen).toEqual(["GET /api/agents"]);
    await screen.unmount();
  });

  it("a challenge the page does not answer: the console names the prop, the chat says it could not start a session", async () => {
    serve({ challenge: true });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const screen = await render(chat({ model: "fast" }));
    await until(() => host().textContent!.includes(en.errors.session), 3000, "the session error");
    expect(q<HTMLTextAreaElement>("textarea")!.readOnly).toBe(true);
    expect(error.mock.calls.flat().join(" ")).toContain("pass <WebAgentsProvider challenge={…}>");
    await screen.unmount();
  });

  it("a manifest that cannot be read: server chat is off and says so, an on-device `llm` still answers", async () => {
    serve({ down: true });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const llm = mockAdapter([say("On the device.")], { id: "device", label: "On-device" });
    const screen = await render(chat({ model: "fast", llm }));
    await until(() => options()[0]?.getAttribute("data-state") === "off", 3000, "the server model off");
    expect(host().textContent).toContain(en.errors.network);
    expect(warn.mock.calls.flat().join(" ")).toContain("Could not read the agent server's manifest at /api/agents");
    await userEvent.click(options()[1]!, { force: true });
    await send("Hi");
    await until(() => reply() === "On the device.", 3000, "the device's answer");
    await screen.unmount();
  });
});

describe("<AgentChat llm>", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    vi.restoreAllMocks();
    cleanupFixtures();
    sessionStorage.clear();
    localStorage.removeItem("web-agents:chat:adapter");
  });

  it("alone runs on the device, with the agent's instructions, and needs no server", async () => {
    const net = serve({ down: true });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const llm = mockAdapter([say("Local answer.")], { id: "device", label: "On-device" });
    const screen = await render(chat({ llm }));
    await send("Hi");
    await until(() => reply() === "Local answer.", 3000, "the device's answer");
    expect(llm.requests[0]!.agent?.instructions).toEqual(["Shop."]);
    expect(options()).toHaveLength(0);
    expect(net.seen.filter((r) => r.startsWith("POST"))).toEqual([]);
    await screen.unmount();
  });

  it("beside `model` gives one switcher across both", async () => {
    const net = serve();
    const llm = mockAdapter([say("Local answer.")], { id: "device", label: "On-device" });
    const screen = await render(chat({ model: "fast", llm }));
    await until(() => options().length === 2, 3000, "the switcher");
    expect(options().map((o) => o.textContent)).toEqual(["fast", "On-device"]);
    await send("Hi");
    await until(() => reply() === "Fast answer.", 3000, "the server model's answer");
    expect(net.models).toEqual(["fast"]);
    await screen.unmount();
  });
});

describe("the replaced props", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    delete (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON];
    resetDeprecations();
    vi.restoreAllMocks();
    cleanupFixtures();
    sessionStorage.clear();
  });

  it("`adapter` still runs the chat and warns once, naming `model` and `llm`", async () => {
    serve();
    (globalThis as { [DEPRECATIONS_ON]?: boolean })[DEPRECATIONS_ON] = true;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const adapter = mockAdapter([say("Old way.")]);
    const screen = await render(chat({ adapter }));
    await send("Hi");
    await until(() => reply() === "Old way.", 3000, "the adapter's answer");
    const lines = warn.mock.calls.map((c) => String(c[0])).filter((l) => l.includes("deprecated"));
    expect(lines).toEqual([
      "[webmcp-agents] <AgentChat adapter> is deprecated: name a server model with `model` (the server defines models), and pass an on-device model as `llm` (createLocalLLM). See /docs/more/migration#chat-adapter",
    ]);
    await screen.unmount();
  });

  it("`adapters` still give a switcher, and warn nothing outside development", async () => {
    serve();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const screen = await render(chat({ adapters: [mockAdapter([], { id: "a", label: "A" }), mockAdapter([], { id: "b", label: "B" })] }));
    expect(options().map((o) => o.textContent)).toEqual(["A", "B"]);
    expect(warn).not.toHaveBeenCalled();
    await screen.unmount();
  });
});

describe("agent.invoke picks its model as <AgentChat> does", () => {
  beforeAll(() => modelContext());
  afterEach(() => {
    vi.restoreAllMocks();
    cleanupFixtures();
  });

  it("goes to the provider's agent server: its default, or the server model `model` names", async () => {
    const net = serve();
    const screen = await render(<Page>{null}</Page>);
    expect((await shopper.invoke("Hi")).text).toBe("Fast answer.");
    expect((await shopper.invoke("Hi", { model: "smart" })).text).toBe("Smart answer.");
    expect(net.models).toEqual([undefined, "smart"]);
    expect(net.seen.filter((s) => s.startsWith("POST"))).toEqual(["POST /api/agents/chat", "POST /api/agents/chat"]);
    await screen.unmount();
  });

  it("runs `llm` on the device, with no request", async () => {
    const net = serve();
    const screen = await render(<Page>{null}</Page>);
    expect((await shopper.invoke("Hi", { llm: mockAdapter([say("On device.")]) })).text).toBe("On device.");
    expect(net.seen.filter((s) => s.startsWith("POST"))).toEqual([]);
    await screen.unmount();
  });

  it("falls back to the app's /api/chat where the provider finds no agent server", async () => {
    const net = serve({ base: "/elsewhere" });
    const screen = await render(<Page>{null}</Page>);
    await shopper.invoke("Hi").catch(() => {}); // /api/chat is not served here: the request is what counts
    expect(net.seen).toContain("POST /api/chat");
    await screen.unmount();
  });
});
