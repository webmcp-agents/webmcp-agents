import { userEvent } from "vitest/browser";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CONFIRM_ATTR,
  CONFIRM_SHOWN_TIMEOUT_MS,
  CONFIRM_TIMEOUT_MS,
  ConfirmationUnavailableError,
  DECLINE_ATTR,
  supersedeWaiting,
  waitForConfirmation,
} from "./confirm";
import { waitingForUser } from "./events";
import { cleanupFixtures, fixture, recordEvents } from "@webmcp-agents/testing";
import { UI_HOST_ATTR } from "./user-yield";

const timeout = (ms: number) => new Promise<"timeout">((r) => setTimeout(() => r("timeout"), ms));

describe("waitForConfirmation", () => {
  afterEach(cleanupFixtures);

  function button(): { el: HTMLButtonElement; onClick: ReturnType<typeof vi.fn> } {
    const el = fixture('<button type="button" toolname="t_confirm">Clear cart</button>').querySelector("button") as HTMLButtonElement;
    const onClick = vi.fn();
    el.addEventListener("click", onClick);
    return { el, onClick };
  }

  it("resolves on a trusted click and keeps it from the element's own handler", async () => {
    const { el, onClick } = button();
    const rec = recordEvents();
    const confirmed = waitForConfirmation('[toolname="t_confirm"]', new AbortController().signal, "t_confirm");
    expect(rec.events).toEqual([{ type: "park", tool: "t_confirm", prompt: 'Click "Clear cart" to confirm', confirm: true }]);
    rec.stop();
    await userEvent.click(el);
    await expect(confirmed).resolves.toBeUndefined();
    expect(onClick).not.toHaveBeenCalled();
    // Settled: later clicks reach the element again.
    await userEvent.click(el);
    expect(onClick).toHaveBeenCalledOnce();
  });

  /**
   * What React Aria's usePress does (react-aria 3.53): after a pointerup on its element it waits 80 ms for the click,
   * watched by a capture listener on the document, and calls `el.click()` itself when none arrived.
   */
  function pressFallback(el: HTMLElement): void {
    el.addEventListener("pointerdown", () => {
      let clicked = false;
      const seen = (): void => {
        clicked = true;
      };
      document.addEventListener("click", seen, true);
      document.addEventListener(
        "pointerup",
        () =>
          setTimeout(() => {
            document.removeEventListener("click", seen, true);
            if (!clicked) el.click();
          }, 80),
        { once: true },
      );
    });
  }

  it("swallows the click a press library re-fires for the confirming click (React Aria)", async () => {
    const { el, onClick } = button();
    pressFallback(el);
    const confirmed = waitForConfirmation('[toolname="t_confirm"]', new AbortController().signal, "t_confirm");
    await userEvent.click(el);
    await expect(confirmed).resolves.toBeUndefined();
    await timeout(200); // past the library's 80 ms
    expect(onClick).not.toHaveBeenCalled();
  });

  it("keeps a re-fired click from following a link", async () => {
    const el = fixture('<a href="#t-confirm-followed" toolname="t_confirm_link">Open GitHub</a>').querySelector("a") as HTMLAnchorElement;
    pressFallback(el);
    const confirmed = waitForConfirmation('[toolname="t_confirm_link"]', new AbortController().signal, "t_confirm_link");
    await userEvent.click(el);
    await expect(confirmed).resolves.toBeUndefined();
    await timeout(200);
    expect(location.hash).not.toBe("#t-confirm-followed");
  });

  it("swallows the re-fired click when the tool's element is inside or around the library's", async () => {
    // React Aria drops unknown attributes, so `toolname` ends up on a child or a wrapper of its control.
    for (const html of [
      '<button type="button" class="press"><span toolname="t_confirm">Clear cart</span></button>',
      '<div toolname="t_confirm"><button type="button" class="press">Clear cart</button></div>',
    ]) {
      const el = fixture(html).querySelector(".press") as HTMLButtonElement;
      const onClick = vi.fn();
      el.addEventListener("click", onClick);
      pressFallback(el);
      const confirmed = waitForConfirmation('[toolname="t_confirm"]', new AbortController().signal, "t_confirm");
      await userEvent.click(el);
      await expect(confirmed).resolves.toBeUndefined();
      await timeout(200);
      expect(onClick).not.toHaveBeenCalled();
      cleanupFixtures();
    }
  });

  it("swallows re-fired clicks on that element only, and only for a moment", async () => {
    const { el, onClick } = button();
    const other = fixture('<button type="button">Other</button>').querySelector("button") as HTMLButtonElement;
    const onOther = vi.fn();
    other.addEventListener("click", onOther);
    const confirmed = waitForConfirmation('[toolname="t_confirm"]', new AbortController().signal, "t_confirm");
    await userEvent.click(el);
    await confirmed;
    other.click();
    expect(onOther).toHaveBeenCalledOnce();
    await timeout(400);
    el.click(); // the page's own scripted clicks work again
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("ignores a script's untrusted click", async () => {
    const { el } = button();
    const ac = new AbortController();
    const confirmed = waitForConfirmation('[toolname="t_confirm"]', ac.signal, "t_confirm").then(() => "confirmed");
    el.click();
    expect(await Promise.race([confirmed, timeout(100)])).toBe("timeout");
    ac.abort();
    await confirmed.catch(() => {});
  });

  it("is cancelled by a trusted click elsewhere on the page", async () => {
    button();
    const other = fixture('<button type="button">Other</button>').querySelector("button") as HTMLButtonElement;
    const confirmed = waitForConfirmation('[toolname="t_confirm"]', new AbortController().signal, "t_confirm").catch((err) => err);
    await userEvent.click(other);
    expect(await confirmed).toMatchObject({ code: "cancelled", message: expect.stringMatching(/clicked elsewhere/) });
  });

  it("is cancelled when the person scrolls, but not by a scroll already under way", async () => {
    const { el } = button();
    await userEvent.hover(el);
    // Momentum from before the prompt: the gesture is already under way when the gate opens, inside its first wheel
    // event, so no round trip to the browser driver sits between them (a loaded runner took longer than the gesture
    // gap when the gate opened first). The rest come back-to-back in the same command.
    let confirmed!: Promise<string | undefined>;
    const opened = new Promise<void>((resolve) =>
      addEventListener(
        "wheel",
        () => {
          confirmed = waitForConfirmation('[toolname="t_confirm"]', new AbortController().signal, "t_confirm").then(
            () => "confirmed",
            (err: { code?: string }) => err.code,
          );
          resolve();
        },
        { capture: true, once: true },
      ),
    );
    await userEvent.wheel(el, { delta: { y: 1 }, times: 4 });
    await opened;
    expect(await Promise.race([confirmed, timeout(50)])).toBe("timeout");
    await timeout(300); // the gesture ends
    await userEvent.wheel(el, { delta: { y: 1 } });
    expect(await confirmed).toBe("cancelled");
  });

  it("ignores clicks inside a library UI and a script's clicks elsewhere", async () => {
    button();
    const ui = fixture(`<div ${UI_HOST_ATTR}><button type="button">Chat</button></div>`).querySelector("button") as HTMLButtonElement;
    const other = fixture('<button type="button">Other</button>').querySelector("button") as HTMLButtonElement;
    const ac = new AbortController();
    const confirmed = waitForConfirmation('[toolname="t_confirm"]', ac.signal, "t_confirm").then(() => "confirmed");
    await userEvent.click(ui);
    other.click();
    other.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    expect(await Promise.race([confirmed, timeout(100)])).toBe("timeout");
    ac.abort();
    await confirmed.catch(() => {});
  });

  it("rejects with an AbortError when the call is cancelled", async () => {
    button();
    const ac = new AbortController();
    const confirmed = waitForConfirmation('[toolname="t_confirm"]', ac.signal, "t_confirm");
    ac.abort();
    await expect(confirmed).rejects.toMatchObject({ name: "AbortError" });
  });

  it("fails closed when nothing clickable matches the selector", async () => {
    await expect(waitForConfirmation('[toolname="missing"]', new AbortController().signal, "missing")).rejects.toBeInstanceOf(
      ConfirmationUnavailableError,
    );
    const { el } = button();
    el.disabled = true;
    await expect(waitForConfirmation('[toolname="t_confirm"]', new AbortController().signal, "t_confirm")).rejects.toBeInstanceOf(
      ConfirmationUnavailableError,
    );
  });

  it("rejects when the element goes away or is disabled while waiting", async () => {
    const { el } = button();
    const removed = waitForConfirmation('[toolname="t_confirm"]', new AbortController().signal, "t_confirm");
    el.remove();
    await expect(removed).rejects.toThrow(/nothing to confirm on/);

    const second = button();
    const disabled = waitForConfirmation('[toolname="t_confirm"]', new AbortController().signal, "t_confirm");
    second.el.disabled = true;
    await expect(disabled).rejects.toBeInstanceOf(ConfirmationUnavailableError);
  });

  it("says nothing about confirming when a tool waits through waitingForUser", () => {
    const rec = recordEvents();
    waitingForUser("t_ask", "Pick a size");
    rec.stop();
    expect(rec.events).toEqual([{ type: "park", tool: "t_ask", prompt: "Pick a size" }]);
    expect(rec.events[0]).not.toHaveProperty("confirm");
  });
});

describe("waitForConfirmation: the chat's Confirm and Decline", () => {
  afterEach(() => {
    vi.useRealTimers();
    cleanupFixtures();
  });

  /** The page control, and the chat's two buttons for `tool` (inside library UI unless `ui` is false). */
  function setup(tool = "t_confirm", ui = true) {
    const el = fixture('<button type="button" toolname="t_confirm">Clear cart</button>').querySelector("button") as HTMLButtonElement;
    const onClick = vi.fn();
    el.addEventListener("click", onClick);
    const box = fixture(
      `<div ${ui ? UI_HOST_ATTR : "data-page"}><button type="button" ${CONFIRM_ATTR}="${tool}">Confirm</button><button type="button" ${DECLINE_ATTR}="${tool}">Decline</button></div>`,
    );
    const [confirm, decline] = box.querySelectorAll("button") as unknown as [HTMLButtonElement, HTMLButtonElement];
    return { el, onClick, box, confirm, decline };
  }

  const wait = (ac = new AbortController()) =>
    waitForConfirmation('[toolname="t_confirm"]', ac.signal, "t_confirm").then(
      () => "confirmed",
      (err: { code?: string; message?: string }) => err,
    );

  it("continues on the person's click on Confirm, and the page control's handler never runs", async () => {
    const { confirm, onClick } = setup();
    const confirmed = wait();
    await userEvent.click(confirm);
    expect(await confirmed).toBe("confirmed");
    expect(onClick).not.toHaveBeenCalled();
  });

  it("answers cancelled, saying the person declined, on the person's click on Decline", async () => {
    const { decline, onClick } = setup();
    const confirmed = wait();
    await userEvent.click(decline);
    expect(await confirmed).toMatchObject({
      code: "cancelled",
      message: expect.stringMatching(/"t_confirm" was waiting for the user's confirmation; the user declined\. Do not call it again/),
    });
    expect(onClick).not.toHaveBeenCalled();
  });

  it("keeps waiting on a script's click or a dispatched click on Confirm or Decline", async () => {
    const { confirm, decline } = setup();
    const ac = new AbortController();
    const confirmed = wait(ac);
    confirm.click();
    decline.click();
    confirm.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    decline.dispatchEvent(new PointerEvent("click", { bubbles: true, composed: true }));
    expect(await Promise.race([confirmed, timeout(150)])).toBe("timeout");
    ac.abort();
    await confirmed;
  });

  it("keeps waiting when the marker is in the page's own markup, not library UI", async () => {
    const { confirm, decline } = setup("t_confirm", false);
    const ac = new AbortController();
    const confirmed = wait(ac);
    await userEvent.click(confirm);
    await userEvent.click(decline);
    expect(await Promise.race([confirmed, timeout(300)])).toBe("timeout");
    ac.abort();
    await confirmed;
  });

  it("keeps waiting when the marker names another tool", async () => {
    const { confirm, decline } = setup("t_other");
    const ac = new AbortController();
    const confirmed = wait(ac);
    await userEvent.click(confirm);
    await userEvent.click(decline);
    expect(await Promise.race([confirmed, timeout(300)])).toBe("timeout");
    ac.abort();
    await confirmed;
  });

  it("continues when the person activates Confirm from the keyboard (Enter, then Space)", async () => {
    for (const key of ["{Enter}", " "]) {
      const { confirm } = setup();
      const confirmed = wait();
      confirm.focus();
      await userEvent.keyboard(key);
      expect(await confirmed).toBe("confirmed");
      cleanupFixtures();
    }
  });

  it("declines from the keyboard too", async () => {
    const { decline } = setup();
    const confirmed = wait();
    decline.focus();
    await userEvent.keyboard("{Enter}");
    expect(await confirmed).toMatchObject({ code: "cancelled" });
  });

  it("does not count a Confirm click as the person's own click, so other waiting calls stay", async () => {
    const { confirm } = setup();
    fixture('<button type="button" toolname="t_second">Place order</button>');
    const ac = new AbortController();
    const second = waitForConfirmation('[toolname="t_second"]', ac.signal, "t_second").then(
      () => "confirmed",
      (err: { code?: string }) => err.code,
    );
    const first = wait();
    await userEvent.click(confirm);
    expect(await first).toBe("confirmed");
    // A call right after the chat's Confirm is not the person starting something else.
    supersedeWaiting("t_next");
    expect(await Promise.race([second, timeout(150)])).toBe("timeout");
    // Compare: a plain click inside the chat does count as the person's own (the devtools' Run, a chip).
    const plain = fixture(`<div ${UI_HOST_ATTR}><button type="button">Chip</button></div>`).querySelector("button") as HTMLButtonElement;
    await userEvent.click(plain);
    supersedeWaiting("t_next");
    expect(await second).toBe("cancelled");
  });

  it("keeps waiting while the person types, scrolls or clicks inside library UI, and a page click still cancels", async () => {
    const { confirm } = setup();
    // inside the library UI element itself (`box` is the fixture's wrapper around it)
    const ui = confirm.parentElement as HTMLElement;
    ui.insertAdjacentHTML(
      "beforeend",
      '<textarea aria-label="Message"></textarea><div data-scroller style="height:40px;overflow:auto"><p style="height:400px">log</p></div>',
    );
    const input = ui.querySelector("textarea") as HTMLTextAreaElement;
    const scroller = ui.querySelector("[data-scroller]") as HTMLDivElement;
    const other = fixture('<button type="button">Other</button>').querySelector("button") as HTMLButtonElement;
    const confirmed = wait();
    await userEvent.click(input);
    await userEvent.keyboard("hello");
    await userEvent.wheel(scroller, { delta: { y: 40 } });
    expect(await Promise.race([confirmed, timeout(300)])).toBe("timeout");
    await userEvent.click(other);
    expect(await confirmed).toMatchObject({ code: "cancelled", message: expect.stringMatching(/clicked elsewhere/) });
  });

  describe("how long it waits", () => {
    const fake = (): void => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    };

    it("waits up to 120 s while library UI shows a Confirm button for the call", async () => {
      setup();
      fake();
      const confirmed = wait();
      await vi.advanceTimersByTimeAsync(CONFIRM_TIMEOUT_MS + 30_000);
      expect(await Promise.race([confirmed, Promise.resolve("waiting")])).toBe("waiting");
      await vi.advanceTimersByTimeAsync(CONFIRM_SHOWN_TIMEOUT_MS - CONFIRM_TIMEOUT_MS - 30_000);
      expect(await confirmed).toMatchObject({ code: "needs_user", message: expect.stringMatching(/within 120 s/) });
    });

    it("can still be confirmed 40 s in while the chat shows it", async () => {
      const { confirm } = setup();
      fake();
      const confirmed = wait();
      await vi.advanceTimersByTimeAsync(40_000);
      vi.useRealTimers();
      await userEvent.click(confirm);
      expect(await confirmed).toBe("confirmed");
    });

    it("gives up after 10 s with no Confirm button shown (no chat on the page)", async () => {
      fixture('<button type="button" toolname="t_confirm">Clear cart</button>');
      fake();
      const confirmed = wait();
      await vi.advanceTimersByTimeAsync(CONFIRM_TIMEOUT_MS);
      expect(await confirmed).toMatchObject({ code: "needs_user", message: expect.stringMatching(/within 10 s/) });
    });

    it("gives up after 10 s when the chat's panel is hidden", async () => {
      const { box } = setup();
      box.style.display = "none";
      fake();
      const confirmed = wait();
      await vi.advanceTimersByTimeAsync(CONFIRM_TIMEOUT_MS);
      expect(await confirmed).toMatchObject({ code: "needs_user" });
    });

    it("gives up after 10 s when the shown button is for another tool or outside library UI", async () => {
      for (const [tool, ui] of [
        ["t_other", true],
        ["t_confirm", false],
      ] as const) {
        setup(tool, ui);
        fake();
        const confirmed = wait();
        await vi.advanceTimersByTimeAsync(CONFIRM_TIMEOUT_MS);
        expect(await confirmed).toMatchObject({ code: "needs_user" });
        vi.useRealTimers();
        cleanupFixtures();
      }
    });

    it("gives up soon after the panel closes past 10 s", async () => {
      const { box } = setup();
      fake();
      const confirmed = wait();
      await vi.advanceTimersByTimeAsync(CONFIRM_TIMEOUT_MS + 5_000);
      expect(await Promise.race([confirmed, Promise.resolve("waiting")])).toBe("waiting");
      box.style.display = "none";
      await vi.advanceTimersByTimeAsync(1_000);
      expect(await confirmed).toMatchObject({ code: "needs_user", message: expect.stringMatching(/within 15 s/) });
    });
  });
});
