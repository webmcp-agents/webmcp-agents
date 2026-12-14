/**
 * Skyline's voice: dictation with the browser's on-device recognition puts the words in the message box, and
 * read-aloud on a reply offers its on-device voice before downloading anything. The recognizer is a stand-in installed
 * before the page loads (CI's Chromium has no on-device recognition), the microphone is Chromium's fake device (the
 * chat still opens it for the level meter), and /api/agents/chat is the kit's mock server, so no key or model is needed.
 */
import { expect, type Page, test } from "@playwright/test";
import { mockChatServer } from "@webmcp-agents/server/testing";
import { text } from "@webmcp-agents/server/testing";
import { defineWebAgent } from "@webmcp-agents/core/agent";

test.use({
  launchOptions: { args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] },
  permissions: ["microphone"],
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("e2e")) {
      sessionStorage.setItem("e2e", "1");
      localStorage.clear();
    }
    // An on-device recognizer that hears "Flights to Dubai": a partial, then the final phrase; ends on stop().
    type Result = { isFinal: boolean; length: number; 0: { transcript: string } };
    class FakeRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      processLocally = false;
      onresult: ((e: { resultIndex: number; results: { length: number; 0: Result } }) => void) | null = null;
      onerror: ((e: { error: string }) => void) | null = null;
      onend: (() => void) | null = null;
      static available = async () => "available";
      static install = async () => true;
      start() {
        const say = (transcript: string, isFinal: boolean) =>
          this.onresult?.({ resultIndex: 0, results: { length: 1, 0: { isFinal, length: 1, 0: { transcript } } } });
        setTimeout(() => say("Flights to", false), 50);
        setTimeout(() => say("Flights to Dubai", true), 120);
      }
      stop() {
        setTimeout(() => this.onend?.(), 10);
      }
      abort() {
        this.stop();
      }
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
  });
});

/**
 * The page asks for Skyline's agent by id; the handler needs it registered. A stand-in with the same id (the real one
 * lists the catalog's tools, whose JSON data Node won't import without attributes): the scripted model ignores it.
 */
const concierge = defineWebAgent({ id: "concierge", instructions: "Help the person find and book a flight." });

/**
 * /api/agents/chat answered in the test process by the real agent server on a scripted model, and the agent server's
 * manifest saying chat is on (as with a key set), so the chat lets the person send.
 */
async function mockChat(page: Page, reply: string): Promise<void> {
  const server = mockChatServer({ steps: [text(reply)], server: { agents: [concierge] } });
  await page.route(
    (url) => url.pathname === "/api/agents",
    async (route) => {
      const response = await route.fetch();
      const manifest = await response.json();
      await route.fulfill({ response, json: { ...manifest, chat: { ...manifest.chat, enabled: true } } });
    },
  );
  await page.route("**/api/agents/chat", async (route) => {
    const req = route.request();
    const res = await server.fetch(req.url(), { method: req.method(), headers: req.headers(), body: req.postData() ?? undefined });
    await route.fulfill({ status: res.status, headers: Object.fromEntries(res.headers), body: Buffer.from(await res.arrayBuffer()) });
  });
}

async function openChat(page: Page) {
  await page.goto("/?latency=0");
  await page.getByRole("button", { name: "Open assistant" }).click();
  return page
    .locator("[data-web-agents-ui]")
    .filter({ has: page.getByRole("textbox") })
    .first();
}

test("dictation puts the spoken words in the message box", async ({ page }) => {
  const chat = await openChat(page);
  await chat.getByRole("button", { name: "Dictate" }).click();
  await expect(chat.getByRole("textbox")).toHaveValue("Flights to Dubai");
  // one name, pressed while it listens
  await chat.getByRole("button", { name: "Dictate", pressed: true }).click();
  await expect(chat.getByRole("button", { name: "Dictate" })).toHaveAttribute("aria-pressed", "false");
  // the words stay for the person to edit and send
  await expect(chat.getByRole("textbox")).toHaveValue("Flights to Dubai");
});

test("read-aloud offers the on-device voice before downloading anything", async ({ page }) => {
  const downloads: string[] = [];
  page.on("request", (r) => {
    if (r.url().includes("huggingface.co")) downloads.push(r.url());
  });
  await mockChat(page, "There are three direct flights to Dubai tomorrow.");
  const chat = await openChat(page);
  await chat.getByRole("textbox").fill("Any flights to Dubai tomorrow?");
  await chat.getByRole("textbox").press("Enter");
  await expect(chat.getByRole("log").getByText("There are three direct flights to Dubai tomorrow.")).toBeVisible();
  await chat.getByRole("button", { name: "Read aloud" }).click();
  await expect(chat.getByText(/^Download a voice \(.+\) to read replies aloud/)).toBeVisible();
  expect(downloads).toEqual([]);
});
