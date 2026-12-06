import { createRedactor } from "@webmcp-agents/core/redact";
import { APICallError, RetryError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, it, vi } from "vitest";
import { createChatHandler } from "../src/server/handler";
import { describeModelError } from "../src/server/model-error";

const URL = "https://api.example.com/v1/responses";

const apiError = (
  statusCode: number,
  message: string,
  { responseBody, responseHeaders }: { responseBody?: string; responseHeaders?: Record<string, string> } = {},
) => new APICallError({ message, url: URL, requestBodyValues: {}, statusCode, isRetryable: false, responseBody, responseHeaders });

const USAGE_LIMIT = "reached its usage limit";
const RATE_LIMIT = "rate-limiting requests";
const TOO_LARGE = "The request is too large for the AI provider's limits. Start a new conversation or try again in a moment.";

describe("describeModelError", () => {
  it.each([
    [429, "You have no credits remaining. Add credits to continue.", "out of credits"],
    [400, "Your credit balance is too low to access the Anthropic API.", "out of credits"],
    [402, "Payment required", "out of credits"],
    [401, "Incorrect API key provided", "rejected the server's API key"],
    [404, "The model `gpt-9` does not exist", "doesn't offer the model"],
    [429, "Rate limit reached for requests", "rate-limiting"],
    [503, "Service unavailable", "having trouble"],
  ])("%i %s → %s", (status, text, expected) => {
    const prod = describeModelError(apiError(status, text), false);
    expect(prod.message).toContain(expected);
    expect(prod.message).not.toContain(text);
    expect(prod.log).toBe(`${status} from https://api.example.com/v1/responses: ${text}`);
    expect(describeModelError(apiError(status, text), true).message).toContain(`(${status} ${text})`);
  });

  it("looks through AI SDK's retry wrapper, and keeps unknown errors generic in production", () => {
    const retried = new RetryError({
      message: "failed after 3 attempts",
      reason: "maxRetriesExceeded",
      errors: [apiError(401, "bad key")],
    });
    expect(describeModelError(retried, false).message).toContain("API key");
    expect(describeModelError(new Error("boom"), false).message).toBe("The assistant had a problem answering. Try again.");
    expect(describeModelError(new Error("boom"), true).message).toContain("(boom)");
  });

  describe("usage caps, rate limits and request size", () => {
    const envelope = (code: string) => JSON.stringify({ error: { message: "Request refused.", code } });

    it.each(["weekly_cap_exceeded", "quota_exceeded", "partner_credit_limit_exceeded"])(
      "429 %s is a usage limit, not a rate limit",
      (code) => {
        const inBody = describeModelError(apiError(429, "Request refused.", { responseBody: envelope(code) }), false);
        expect(inBody.message).toBe("The AI provider account has reached its usage limit, so the assistant can't answer right now.");
        const inMessage = describeModelError(apiError(429, `Request refused (${code}).`), false);
        expect(inMessage.message).toContain(USAGE_LIMIT);
        expect(inMessage.message).not.toContain(RATE_LIMIT);
      },
    );

    it("429 rate_limit_exceeded keeps the rate-limit sentence, even when the text links to billing", () => {
      const groq = apiError(
        429,
        "Rate limit reached for model `llama-3.3-70b-versatile`. Upgrade at https://console.groq.com/settings/billing",
        {
          responseBody: envelope("rate_limit_exceeded"),
        },
      );
      expect(describeModelError(groq, false).message).toContain(RATE_LIMIT);
    });

    it("a bare 429 is a rate limit", () => {
      expect(describeModelError(apiError(429, ""), false).message).toContain(RATE_LIMIT);
    });

    it("413 is too large, with the provider's text in development only", () => {
      const err = apiError(413, "Request too large for model: tokens per minute limit");
      expect(describeModelError(err, false).message).toBe(TOO_LARGE);
      expect(describeModelError(err, true).message).toBe(`${TOO_LARGE} (413 Request too large for model: tokens per minute limit)`);
    });

    it("Groq's 413 stays too large, even when the text links to billing", () => {
      const groq = apiError(
        413,
        "Request too large for model `openai/gpt-oss-120b` on tokens per minute (TPM): Limit 8000, Requested 9500. Need more tokens? Upgrade to Dev Tier today at https://console.groq.com/settings/billing",
        { responseBody: envelope("rate_limit_exceeded") },
      );
      const described = describeModelError(groq, false);
      expect(described.code).toBe("request_too_large");
      expect(described.message).toBe(TOO_LARGE);
    });

    it("a body that is not JSON falls back to the status category", () => {
      const err = apiError(502, "", { responseBody: "<html>Bad gateway</html>" });
      expect(() => describeModelError(err, true)).not.toThrow();
      expect(describeModelError(err, false).message).toContain("having trouble");
      expect(describeModelError(err, false).log).toBe(`502 from ${URL}: <html>Bad gateway</html>`);
    });
  });

  describe("the provider's request id", () => {
    const failed = (responseHeaders?: Record<string, string>) => apiError(500, "Internal error", { responseHeaders });

    it.each([true, false])("goes in the log only (dev: %s)", (dev) => {
      const description = describeModelError(failed({ "x-request-id": "req_123" }), dev);
      expect(description.log).toBe(`500 from ${URL}: Internal error  (request id req_123)`);
      expect(description.message).not.toContain("req_123");
    });

    it("reads the request-id spelling", () => {
      expect(describeModelError(failed({ "request-id": "01HX.abc:9-z" }), false).log).toMatch(/\(request id 01HX\.abc:9-z\)$/);
    });

    it.each([
      ["no header", undefined],
      ["an over-long header", { "x-request-id": "a".repeat(129) }],
      ["a header with a newline", { "x-request-id": "req_1\n500 from elsewhere: forged" }],
      ["a header with a space", { "x-request-id": "req 1" }],
    ])("adds nothing for %s", (_, headers) => {
      const description = describeModelError(failed(headers), false);
      expect(description.log).toBe(`500 from ${URL}: Internal error`);
    });

    it("accepts a 128-character id", () => {
      const id = "a".repeat(128);
      expect(describeModelError(failed({ "x-request-id": id }), false).log).toContain(`(request id ${id})`);
    });
  });

  it("the handler streams the description as the error part", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const model = new MockLanguageModelV4({
      doStream: async () => {
        throw apiError(429, "You have no credits remaining.");
      },
    });
    const res = await createChatHandler({ model })(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: "hi" }] }], tools: [] }),
      }),
    );
    const body = await res.text();
    expect(body).toContain('"type":"error"');
    expect(body).toContain("out of credits");
    expect(error).toHaveBeenCalledWith(expect.stringContaining("429 from https://api.example.com/v1/responses: You have no credits"));
    error.mockRestore();
  });
});

describe("describeModelError: a model-list suggestion", () => {
  const notFound = apiError(404, "The model `llama-3.3-70b` does not exist");

  it("ends the development message for a 404 with the suggestion, never the log", () => {
    const dev = describeModelError(notFound, true, undefined, "groq/llama-3.3-70b-versatile");
    expect(dev.message).toMatch(/doesn't offer the model.*Did you mean groq\/llama-3\.3-70b-versatile\?$/);
    expect(dev.log).not.toContain("Did you mean");
  });

  it("is left out in production, for other statuses, and without one", () => {
    expect(describeModelError(notFound, false, undefined, "groq/llama-3.3-70b-versatile").message).toBe(
      "The AI provider doesn't offer the model this server is set to use.",
    );
    expect(describeModelError(apiError(401, "Invalid API Key"), true, undefined, "groq/x").message).not.toContain("Did you mean");
    expect(describeModelError(notFound, true).message).not.toContain("Did you mean");
  });
});

describe("describeModelError: a 400 for a model the key cannot use (D17)", () => {
  const NOT_OFFERED = "The AI provider doesn't offer the model this server is set to use.";

  it.each([
    ["message", apiError(400, "Unsupported model: humain-m3")],
    ["body", apiError(400, "Bad Request", { responseBody: '{"message":"Unsupported model: humain-m3"}' })],
    ["code", apiError(400, "Bad Request", { responseBody: '{"code":"model_not_found"}' })],
  ])("gives the model-not-offered sentence (in the %s)", (_where, err) => {
    expect(describeModelError(err, false).message).toBe(NOT_OFFERED);
    expect(describeModelError(err, false).code).toBe("model_unavailable");
  });

  it("ends the development text with the suggestion, never production's", () => {
    const err = apiError(400, "Unsupported model: humain-m3");
    const dev = describeModelError(err, true, undefined, "humain/humain-m3-preview");
    expect(dev.message).toMatch(/Did you mean humain\/humain-m3-preview\?$/);
    expect(dev.detail).toBe("400 Unsupported model: humain-m3 Did you mean humain/humain-m3-preview?");
    const prod = describeModelError(err, false, undefined, "humain/humain-m3-preview");
    expect(prod.message).toBe(NOT_OFFERED);
    expect(prod.detail).toBeUndefined();
  });

  it("leaves another 400 generic", () => {
    const other = describeModelError(apiError(400, "messages: field required"), false);
    expect(other.message).toBe("The assistant had a problem answering. Try again.");
    expect(other.code).toBe("unknown");
  });
});

describe("describeModelError: code, sentence and detail (D18)", () => {
  it.each([
    [apiError(429, "Request refused.", { responseBody: '{"code":"weekly_cap_exceeded"}' }), "provider_limit"],
    [apiError(402, "Payment required"), "provider_limit"],
    [apiError(401, "Invalid API Key"), "provider_auth"],
    [apiError(403, "Forbidden"), "provider_auth"],
    [apiError(404, "Not found"), "model_unavailable"],
    [apiError(413, "Too large"), "request_too_large"],
    [apiError(429, "Slow down"), "rate_limited"],
    [apiError(503, "Overloaded"), "busy"],
    [apiError(418, "Teapot"), "unknown"],
    [new Error("boom"), "unknown"],
  ])("%#: maps the failure to %s", (err, code) => {
    expect(describeModelError(err, false).code).toBe(code);
  });

  it("gives the category sentence alone, in development too", () => {
    const err = apiError(401, "Invalid API Key");
    const sentence = "The AI provider rejected the server's API key, so the assistant can't answer right now.";
    expect(describeModelError(err, false).sentence).toBe(sentence);
    expect(describeModelError(err, true).sentence).toBe(sentence);
    expect(describeModelError(err, true).message).toBe(`${sentence} (401 Invalid API Key)`);
  });

  it("adds a detail in development only: the status and the provider's text", () => {
    const err = apiError(401, "Invalid API Key");
    expect(describeModelError(err, true).detail).toBe("401 Invalid API Key");
    expect(describeModelError(err, false).detail).toBeUndefined();
    expect(describeModelError(new Error("boom"), true).detail).toBe("boom");
    expect(describeModelError(new Error("boom"), false).detail).toBeUndefined();
  });

  it("redacts the sentence and the detail", () => {
    const KEY = "sk-proj-0123456789abcdefghijklmnop";
    const description = describeModelError(apiError(401, `Incorrect API key provided: ${KEY}`), true, createRedactor());
    expect(description.detail).toContain("[REDACTED]");
    expect(`${description.sentence}${description.detail}`).not.toContain(KEY);
  });
});
