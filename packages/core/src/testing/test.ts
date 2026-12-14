/**
 * `test`, extended with the kit's fixtures. Vitest sets up only the fixtures a test destructures, so a Node test that
 * destructures none pays for no browser fixture.
 */
import type { ModelContextToolResult } from "../index";
import type { WebTool } from "../web-tool";
import { configureRedaction, getRedactor, type Redactor } from "../redact/redactor";
import { test as base } from "vitest";
import { type FakeUser, fakeUser } from "./fake-user";
import { deferCleanup, once } from "./guard";
import { type EventLog, recordEvents } from "./helpers/events";
import { type CallToolOptions, callTool, type MockedTool, type MockToolDefinition, type MockToolImpl, mockTool } from "./helpers/tools";
import { sleep } from "./helpers/wait";
import { createMount, type Mount } from "./mount";

/** The `tools` fixture: the page's tools, as an agent reaches them. */
export interface ToolsFixture {
  /** `callTool`: the tool's MCP result (never rejects for the tool's own failure). */
  call(tool: string | WebTool, input?: Record<string, unknown>, options?: CallToolOptions): Promise<ModelContextToolResult | null>;
  /** The names of the tools registered right now, sorted. */
  list(): Promise<string[]>;
  /** `mockTool`, unregistered after the test. */
  mock(name: string, impl?: MockToolImpl): MockedTool;
  mock(name: string, definition: MockToolDefinition, impl?: MockToolImpl): MockedTool;
  /** Resolve once the tool list has been quiet (no `toolchange`) for `quietMs` (default 150), e.g. after a navigation. */
  settled(quietMs?: number): Promise<void>;
}

/** The fixtures the kit's `test` adds. */
export interface WebAgentsFixtures {
  /** The page's tools: `call`, `list`, `mock`, `settled`. Mocks are unregistered after the test. */
  tools: ToolsFixture;
  /** Every `AgentEvent` from the start of the test; recording stops after it. */
  events: EventLog;
  /** Trusted input: `confirm`, `confirmInChat`, `declineInChat`, `answer`, `moveOn`, `scroll`, `click`, `type`. Browser mode only. */
  user: FakeUser;
  /** Mount HTML or a React element; removed (React roots unmounted) after the test. Browser mode only. */
  mount: Mount;
  /** A fresh page redactor (`configureRedaction({})`), reset again after the test. */
  redactor: Redactor;
}

/**
 * Vitest's `test` with the kit's fixtures: `tools`, `events`, `user`, `mount` and `redactor`. Use it like `test`;
 * destructure what the test needs. `@webmcp-agents/client/testing` extends it with `runs` and `spans`.
 *
 * @example
 * test("adds to the cart", async ({ tools, events, mount }) => {
 *   mount('<form toolname="add_to_cart" tooldescription="Add mugs" toolautosubmit><input name="qty"><button>Add</button></form>');
 *   expect(await tools.call("add_to_cart", { qty: "2" })).toBeToolResult();
 *   expect(events).toHaveFilled("qty", "2");
 * });
 */
export const test = base.extend<WebAgentsFixtures>({
  // biome-ignore lint/correctness/noEmptyPattern: Vitest reads the fixtures a fixture needs from this pattern
  tools: async ({}, use) => {
    const mocks: MockedTool[] = [];
    const cleanup = once(() => {
      for (const m of mocks.splice(0)) m.unregister();
    });
    deferCleanup(cleanup);
    const mock = ((name: string, a?: MockToolDefinition | MockToolImpl, b?: MockToolImpl) => {
      const m = typeof a === "function" || a === undefined ? mockTool(name, a) : mockTool(name, a, b);
      mocks.push(m);
      return m;
    }) as ToolsFixture["mock"];
    await use({
      call: callTool,
      list: async () => {
        const mc = typeof document === "undefined" ? undefined : document.modelContext;
        return mc ? (await mc.getTools()).map((t) => t.name).sort() : [];
      },
      mock,
      async settled(quietMs = 150) {
        const mc = document.modelContext;
        if (!mc) return;
        let last = performance.now();
        const onChange = (): void => {
          last = performance.now();
        };
        mc.addEventListener("toolchange", onChange);
        try {
          while (performance.now() - last < quietMs) await sleep(Math.max(10, quietMs - (performance.now() - last)));
        } finally {
          mc.removeEventListener("toolchange", onChange);
        }
      },
    });
    await cleanup();
  },
  // biome-ignore lint/correctness/noEmptyPattern: see above
  events: async ({}, use) => {
    const log = recordEvents();
    await use(log);
    log.stop();
  },
  // biome-ignore lint/correctness/noEmptyPattern: see above
  user: async ({}, use) => {
    await use(await fakeUser());
  },
  // biome-ignore lint/correctness/noEmptyPattern: see above
  mount: async ({}, use) => {
    const { mount, unmountAll } = await createMount();
    const cleanup = once(unmountAll);
    deferCleanup(cleanup);
    await use(mount);
    await cleanup();
  },
  // biome-ignore lint/correctness/noEmptyPattern: see above
  redactor: async ({}, use: (value: Redactor) => Promise<void>) => {
    configureRedaction({});
    const reset = once(() => configureRedaction({}));
    deferCleanup(reset);
    await use(getRedactor());
    await reset();
  },
});
