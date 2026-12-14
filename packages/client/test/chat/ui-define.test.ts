/**
 * The catalog without a page: ids (R-UI-7), the schema subset's checker and the Standard Schema hook (D14, R-UI-5),
 * the result an answer becomes (D12), a component as a chat tool, and the URL rule (D15, R-UI-9).
 */
import { describe, expect, it, vi } from "vitest";
import { createChatToolRegistry, waitForAnswer } from "../../src/chat/session/chat-tools";
import { answerOutput, catalogTool, registerCatalog, uiCallOf } from "../../src/chat/session/chat-ui";
import { LIMITS } from "@webmcp-agents/core/internal";
import type { AgentPart } from "@webmcp-agents/core/internal";
import {
  askChoice,
  askForm,
  catalog,
  createChatCatalog,
  defineChatComponent,
  type FormField,
  formFieldDefault,
  safeUrl,
  showCard,
  showTable,
} from "../../src/chat/ui";
import { checkInput } from "../../src/chat/ui/validate";
import type { ChatJsonSchema, StandardSchemaV1 } from "../../src/chat/ui/types";

type ToolPart = Extract<AgentPart, { type: "tool" }>;

const seatMap = (id = "show_seat_map") =>
  defineChatComponent<{ flight: string }, string>({
    id,
    description: "Show a seat map and let the person pick a seat.",
    inputSchema: { type: "object", properties: { flight: { type: "string", minLength: 1 } }, required: ["flight"] },
    asks: true,
    render: () => null,
  });

/** A call context that records waits and answers them with whatever the test resolves. */
function context() {
  const registry = createChatToolRegistry();
  const signal = new AbortController().signal;
  const waited = vi.fn();
  return {
    registry,
    ctx: {
      signal,
      waitForAnswer: (options?: Parameters<typeof waitForAnswer>[3]) => {
        waited(options);
        return waitForAnswer(registry, "c1", signal, options);
      },
    },
    waited,
  };
}

describe("defineChatComponent and createChatCatalog (R-UI-7)", () => {
  it("refuses an id that is not a valid tool name", () => {
    expect(() => seatMap("show seat map")).toThrow('"show seat map" is not a valid tool name');
    expect(() => seatMap("")).toThrow("is not a valid tool name");
    expect(() => seatMap("x".repeat(129))).toThrow("is not a valid tool name");
  });

  it("refuses a repeated id when the catalog is created, naming it", () => {
    expect(() => createChatCatalog([seatMap(), askChoice, seatMap()])).toThrow('two components have the id "show_seat_map"');
    expect(createChatCatalog([seatMap(), askChoice]).map((c) => c.id)).toEqual(["show_seat_map", "ask_choice"]);
  });

  it("`ui` as an object of components by name is read as a list, in the order written, each once", async () => {
    const { toCatalog } = await import("../../src/chat/session/chat-ui");
    const mine = seatMap();
    expect(toCatalog({ askChoice, showCard, mine })?.map((c) => c.id)).toEqual(["ask_choice", "show_card", "show_seat_map"]);
    // spreading the built-in catalog brings each component under its index and again under its name
    expect(toCatalog({ ...catalog, mine })?.map((c) => c.id)).toEqual([...catalog.map((c) => c.id), "show_seat_map"]);
    expect(toCatalog({ askChoice, nothing: undefined })?.map((c) => c.id)).toEqual(["ask_choice"]);
    expect(toCatalog(catalog)).toBe(catalog);
    expect(toCatalog(undefined)).toBeUndefined();
    // @ts-expect-error a built-in name holds its own component
    toCatalog({ askChoice: showCard });
    // @ts-expect-error every entry is a component
    toCatalog({ mine: 5 });
  });

  it("the built-in catalog has the eight ids in order, and every schema fits the request limits", () => {
    expect(catalog.map((c) => c.id)).toEqual([
      "ask_confirmation",
      "ask_choice",
      "ask_form",
      "show_list",
      "show_card",
      "show_table",
      "show_details",
      "show_notice",
    ]);
    // each built-in is also on the catalog under its name, with its own type (an editor lists them after `catalog.`)
    expect(catalog.askChoice).toBe(askChoice);
    expect(catalog[1]).toBe(catalog.askChoice);
    expect(
      Object.keys(catalog)
        .filter((k) => Number.isNaN(Number(k)))
        .sort(),
    ).toEqual(["askChoice", "askConfirmation", "askForm", "showCard", "showDetails", "showList", "showNotice", "showTable"]);
    expect(Object.isFrozen(catalog)).toBe(true);
    expect([...catalog, seatMap()]).toHaveLength(9);
    for (const c of catalog) {
      expect(JSON.stringify(c.inputSchema).length, c.id).toBeLessThanOrEqual(LIMITS.schemaBytes);
      expect(c.description.length, c.id).toBeLessThanOrEqual(LIMITS.description);
    }
  });

  it("a repeated id in a raw ui array is refused when the chat registers it", () => {
    const registry = createChatToolRegistry();
    expect(() => registerCatalog(registry, [askChoice, askChoice])).toThrow('"ask_choice" is already registered');
    // nothing half-registered is left behind
    expect(registry.list()).toEqual([]);
  });
});

describe("the schema subset's checker (D14)", () => {
  const schema: ChatJsonSchema = {
    type: "object",
    properties: {
      name: { type: "string", minLength: 1, maxLength: 5 },
      kind: { type: "string", enum: ["a", "b"] },
      code: { type: "string", pattern: "[A-Z]{2}" },
      qty: { type: "integer", minimum: 1, maximum: 3 },
      price: { type: "number" },
      gift: { type: "boolean" },
      tags: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 2 },
    },
    required: ["name"],
  };
  const ok = { name: "mug" };

  it.each([
    [{ ...ok, name: 3 }, "name: must be a string"],
    [{ ...ok, name: "" }, "name: must not be empty"],
    [{ ...ok, name: "teapots" }, "name: must be at most 5 characters"],
    [{ ...ok, kind: "c" }, 'kind: must be one of "a", "b"'],
    [{ ...ok, code: "usd" }, "code: must match [A-Z]{2}"],
    [{ ...ok, qty: 1.5 }, "qty: must be a whole number"],
    [{ ...ok, qty: 4 }, "qty: must be at most 3"],
    [{ ...ok, price: "9" }, "price: must be a number"],
    [{ ...ok, price: Number.NaN }, "price: must be a number"],
    [{ ...ok, gift: "yes" }, "gift: must be true or false"],
    [{ ...ok, tags: "a" }, "tags: must be a list"],
    [{ ...ok, tags: [] }, "tags: must have at least 1 item"],
    [{ ...ok, tags: ["a", "b", "c"] }, "tags: must have at most 2 items"],
    [{ ...ok, tags: ["a", 2] }, "tags[1]: must be a string"],
    [{}, "name: is required"],
    [[], "input: must be an object"],
  ])("%j → %s", (value, error) => {
    expect(checkInput(schema, value)).toEqual({ ok: false, error });
  });

  it("keeps only declared keys, and reads null as not given", () => {
    expect(checkInput(schema, { name: "mug", extra: "<script>", gift: null, tags: ["x"] })).toEqual({
      ok: true,
      value: { name: "mug", tags: ["x"] },
    });
  });

  it("runs a Standard Schema validator after the subset, sync or async", async () => {
    const even: StandardSchemaV1<unknown, { n: number }> = {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: async (v) =>
          (v as { n: number }).n % 2 === 0 ? { value: v as { n: number } } : { issues: [{ message: "must be even", path: ["n"] }] },
      },
    };
    const c = defineChatComponent({
      id: "show_even",
      description: "Shows an even number.",
      inputSchema: { type: "object", properties: { n: { type: "integer" } }, required: ["n"] },
      validate: even,
      render: () => null,
    });
    expect(await c.parse({ n: 2 })).toEqual({ ok: true, value: { n: 2 } });
    expect(await c.parse({ n: 3 })).toEqual({ ok: false, error: "n: must be even" });
    // the subset first: a validator never sees a value of the wrong shape
    expect(await c.parse({ n: "2" })).toEqual({ ok: false, error: "n: must be a number" });
  });
});

describe("a component as a chat tool (D12, R-UI-5)", () => {
  it("bad input answers Error [invalid_input] naming what is wrong, without waiting", async () => {
    const { ctx, waited } = context();
    const out = await catalogTool(askChoice).call({ id: "c1", name: "ask_choice", input: { question: "Which?", options: [] } }, ctx);
    expect(out.isError).toBe(true);
    expect(out.content[0]!.text).toBe("Error [invalid_input]: ask_choice: options: must have at least 1 item");
    expect(waited).not.toHaveBeenCalled();
  });

  it("a password field in ask_form is invalid input (R-UI-10)", async () => {
    const { ctx } = context();
    const input = { title: "Sign in", fields: [{ name: "pw", label: "Password", type: "password" }] };
    const out = await catalogTool(askForm).call({ id: "c1", name: "ask_form", input }, ctx);
    expect(out.content[0]!.text).toMatch(
      /^Error \[invalid_input\]: ask_form: fields\[0\]\.type: must be one of "text", "number", "boolean", "choice", "date", "email"$/,
    );
  });

  it("ask_form's own rules (a choice without options, a repeated name) are invalid input", async () => {
    const { ctx } = context();
    const choice = { title: "Size", fields: [{ name: "size", label: "Size", type: "choice" }] };
    expect((await catalogTool(askForm).call({ id: "c1", name: "ask_form", input: choice }, ctx)).content[0]!.text).toContain(
      "fields.0.options: a choice field needs options",
    );
  });

  it("a display component answers shown at once; a card with actions waits; an asking one waits with a cancel result", async () => {
    const { ctx, waited, registry } = context();
    const shown = await catalogTool(showTable).call(
      { id: "c1", name: "show_table", input: { columns: [{ label: "A" }], rows: [["1"]] } },
      ctx,
    );
    expect(shown).toEqual({ content: [{ type: "text", text: "Shown to the user." }], structuredContent: { outcome: "shown" } });
    expect(waited).not.toHaveBeenCalled();

    const card = catalogTool(showCard).call(
      {
        id: "c1",
        name: "show_card",
        input: {
          title: "Mug",
          actions: [
            { id: "buy", label: "Buy" },
            { id: "save", label: "Save" },
          ],
        },
      },
      ctx,
    );
    await vi.waitFor(() => expect(registry.waiting()).toEqual(["c1"]));
    expect(waited).toHaveBeenCalledWith({ cancelled: answerOutput("cancel") });
    registry.answer("c1", answerOutput("accept", "save"));
    expect((await card).structuredContent).toEqual({ outcome: "accept", value: "save" });
  });

  it("no timeout: a question still waits after ten minutes (R-UI-4)", async () => {
    vi.useFakeTimers();
    try {
      const { ctx, registry } = context();
      let settled = false;
      void catalogTool(askChoice)
        .call({ id: "c1", name: "ask_choice", input: { question: "Which?", options: [{ id: "a", label: "A" }] } }, ctx)
        .then(() => {
          settled = true;
        });
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(settled).toBe(false);
      expect(registry.waiting()).toEqual(["c1"]);
      registry.cancel();
      await vi.advanceTimersByTimeAsync(0);
      expect(settled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("answerOutput (D12)", () => {
  it("text plus structured data: value, values for a record, nothing for decline / cancel / shown", () => {
    expect(answerOutput("accept", "express")).toEqual({
      content: [{ type: "text", text: 'The user answered. Answer: "express"' }],
      structuredContent: { outcome: "accept", value: "express" },
    });
    expect(answerOutput("accept", ["a", "b"]).structuredContent).toEqual({ outcome: "accept", value: ["a", "b"] });
    expect(answerOutput("accept", { name: "Ann", date: "2026-12-24" }).structuredContent).toEqual({
      outcome: "accept",
      values: { name: "Ann", date: "2026-12-24" },
    });
    expect(answerOutput("accept").structuredContent).toEqual({ outcome: "accept" });
    expect(answerOutput("decline", "ignored").structuredContent).toEqual({ outcome: "decline" });
    expect(answerOutput("cancel").content[0]!.text).toContain("did not answer");
  });

  it("an answer over 8 KB keeps the outcome, marks it truncated and cuts the text", () => {
    const out = answerOutput("accept", { note: "x".repeat(10_000) });
    expect(out.structuredContent).toEqual({ outcome: "accept", truncated: true });
    expect(JSON.stringify(out.structuredContent).length).toBeLessThanOrEqual(LIMITS.structuredContentBytes);
    expect(out.content[0]!.text).toMatch(/…\(truncated\)$/);
  });
});

describe("uiCallOf: a tool part as a catalog call", () => {
  const part = (patch: Partial<ToolPart>): ToolPart => ({
    type: "tool",
    id: "c1",
    name: "ask_choice",
    input: {
      question: "Which?",
      options: [
        { id: "std", label: "Standard" },
        { id: "exp", label: "Express" },
      ],
    },
    state: "awaiting-answer",
    ...patch,
  });
  const answer = vi.fn(() => true);

  it("maps the part's state and result", () => {
    expect(uiCallOf(part({}), catalog, [], answer)?.state).toBe("waiting");
    expect(uiCallOf(part({ state: "cancelled" }), catalog, [], answer)?.state).toBe("dismissed");
    const done = uiCallOf(part({ state: "done", output: answerOutput("accept", "exp") }), catalog, [], answer)!;
    expect(done.state).toBe("answered");
    expect(done.result).toEqual({ outcome: "accept", value: "exp" });
    expect(uiCallOf(part({ state: "done", output: answerOutput("cancel") }), catalog, [], answer)?.state).toBe("dismissed");
  });

  it("is undefined for a failed call, an unknown name, bad input, or a name a page tool has", () => {
    expect(uiCallOf(part({ state: "error" }), catalog, [], answer)).toBeUndefined();
    expect(uiCallOf(part({ name: "add_to_cart" }), catalog, [], answer)).toBeUndefined();
    expect(uiCallOf(part({ input: { question: "Which?", options: [] } }), catalog, [], answer)).toBeUndefined();
    expect(uiCallOf(part({}), [askForm], [], answer)).toBeUndefined();
    expect(uiCallOf(part({}), catalog, [{ name: "ask_choice", description: "page's own", inputSchema: {} }], answer)).toBeUndefined();
  });

  it("answer() answers only while the call waits", () => {
    uiCallOf(part({}), catalog, [], answer)!.answer("accept", "exp");
    expect(answer).toHaveBeenCalledWith("c1", answerOutput("accept", "exp"));
    answer.mockClear();
    uiCallOf(part({ state: "done", output: answerOutput("accept", "exp") }), catalog, [], answer)!.answer("accept", "std");
    expect(answer).not.toHaveBeenCalled();
  });
});

describe("review fixes: pending state, validated rendering, form defaults", () => {
  const choiceInput = { question: "Which?", options: [{ id: "std", label: "Standard" }] };
  const toolPart = (patch: Partial<ToolPart>): ToolPart => ({
    type: "tool",
    id: "c9",
    name: "ask_choice",
    input: choiceInput,
    state: "running",
    ...patch,
  });

  it("an asking call is pending, and answers nothing, until it really waits (fix 2, R-UI-3)", () => {
    const answer = vi.fn(() => true);
    const running = uiCallOf(toolPart({}), catalog, [], answer)!;
    expect(running.state).toBe("pending");
    running.answer("accept", "std");
    expect(answer).not.toHaveBeenCalled();
    expect(uiCallOf(toolPart({ state: "awaiting-answer" }), catalog, [], answer)!.state).toBe("waiting");
    // a component that asks nothing is shown at once
    const table = toolPart({ name: "show_table", input: { columns: [{ label: "A" }], rows: [["1"]] } });
    expect(uiCallOf(table, catalog, [], answer)!.state).toBe("shown");
  });

  it("nothing renders from input that fails the call's own validation (fix 3, R-UI-5)", () => {
    const answer = vi.fn(() => true);
    const twoDates = {
      title: "When?",
      fields: [
        { name: "date", label: "Date", type: "date" },
        { name: "date", label: "Again", type: "date" },
      ],
    };
    const noOptions = { title: "Pick", fields: [{ name: "speed", label: "Speed", type: "choice" }] };
    for (const input of [twoDates, noOptions]) {
      // passes the schema subset, fails askForm's `validate`
      expect(askForm.check(input).ok).toBe(true);
      expect(uiCallOf(toolPart({ name: "ask_form", input }), catalog, [], answer)).toBeUndefined();
    }
  });

  it("with an async validator, nothing renders before the call has validated the input (fix 3)", () => {
    const answer = vi.fn(() => true);
    const strict = defineChatComponent<{ question: string }>({
      id: "ask_async",
      description: "Async.",
      inputSchema: { type: "object", properties: { question: { type: "string" } }, required: ["question"] },
      asks: true,
      validate: { "~standard": { version: 1, vendor: "test", validate: async (v) => ({ value: v as { question: string } }) } },
      render: () => null,
    });
    const at = (state: ToolPart["state"]) =>
      uiCallOf(toolPart({ name: "ask_async", input: { question: "Q?" }, state }), [strict], [], answer);
    expect(at("running")).toBeUndefined();
    expect(at("cancelled")).toBeUndefined();
    expect(at("awaiting-answer")?.state).toBe("waiting");
    expect(at("done")?.state).toBe("shown");
  });

  it("a form default that does not fit its field is dropped (fix 4, R-UI-10)", () => {
    const f = (type: FormField["type"], dflt: string, options?: FormField["options"]): FormField => ({
      name: "x",
      label: "X",
      type,
      default: dflt,
      ...(options && { options }),
    });
    expect(formFieldDefault(f("choice", "nope", [{ id: "std", label: "Standard" }]))).toBeUndefined();
    expect(formFieldDefault(f("choice", "std", [{ id: "std", label: "Standard" }]))).toBe("std");
    expect(formFieldDefault(f("number", "abc"))).toBeUndefined();
    expect(formFieldDefault(f("number", " 2 "))).toBe("2");
    expect(formFieldDefault(f("date", "2026-02-30"))).toBeUndefined();
    expect(formFieldDefault(f("date", "tomorrow"))).toBeUndefined();
    expect(formFieldDefault(f("date", "2026-12-24"))).toBe("2026-12-24");
    expect(formFieldDefault(f("email", "not-an-email"))).toBeUndefined();
    expect(formFieldDefault(f("boolean", "true"))).toBe(true);
    expect(formFieldDefault(f("boolean", "yes"))).toBeUndefined();
    expect(formFieldDefault(f("text", "Ada"))).toBe("Ada");
  });
});

describe("safeUrl (D15, R-UI-9)", () => {
  it.each([
    ["javascript:alert(1)", undefined],
    [" JavaScript:alert(1)", undefined],
    ["data:text/html,<b>x</b>", undefined],
    ["vbscript:msgbox", undefined],
    ["blob:https://example.com/x", undefined],
    ["https://user:pw@example.com/", undefined],
    ["https://example.com/a?b=1", { href: "https://example.com/a?b=1", external: true }],
    ["http://example.com/", { href: "http://example.com/", external: true }],
    ["/products/mug-01", { href: "/products/mug-01", external: false }],
    ["//evil.example/x", { href: "http://evil.example/x", external: true }],
  ])("%s", (raw, expected) => {
    expect(safeUrl(raw)).toEqual(expected);
  });
});
