import { createElement, type KeyboardEvent } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { type ComposerState, isSendKey, type UseComposerOptions, useComposer } from "../../src/chat/hooks/use-composer";

let captured!: ComposerState;

/** Calls the hook with its options and keeps what it returned. */
function Probe({ options }: { options: UseComposerOptions }) {
  captured = useComposer(options);
  return null;
}

/** Renders the hook once (server render: no DOM) and returns what it returned; its actions call the given spies. */
function composer(overrides: Partial<UseComposerOptions> = {}) {
  const onChange = vi.fn();
  const onSend = vi.fn(() => true);
  const onStop = vi.fn();
  const options: UseComposerOptions = { value: "hello", onChange, onSend, onStop, streaming: false, unavailable: null, ...overrides };
  renderToString(createElement(Probe, { options }));
  return { state: captured, onChange, onSend, onStop };
}

/** A keydown as React hands it to the textarea, with a spy on `preventDefault`. */
function key(init: { key: string; shiftKey?: boolean; isComposing?: boolean }) {
  const preventDefault = vi.fn();
  const event = {
    key: init.key,
    shiftKey: init.shiftKey ?? false,
    nativeEvent: { isComposing: init.isComposing ?? false },
    preventDefault,
  } as unknown as KeyboardEvent<HTMLTextAreaElement>;
  return { event, preventDefault };
}

describe("useComposer: Enter, Shift+Enter, IME, Stop (design D7)", () => {
  it("Enter sends the draft and clears it", () => {
    const { state, onSend, onChange } = composer();
    const { event, preventDefault } = key({ key: "Enter" });
    state.onKeyDown(event);
    expect(preventDefault).toHaveBeenCalled();
    expect(onSend).toHaveBeenCalledWith("hello");
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("keeps the draft when the send was refused (a restore is under way)", () => {
    const { state, onChange } = composer({ onSend: () => false });
    state.onKeyDown(key({ key: "Enter" }).event);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("Shift+Enter is a newline: nothing is sent and the key is not stopped", () => {
    const { state, onSend } = composer();
    const { event, preventDefault } = key({ key: "Enter", shiftKey: true });
    state.onKeyDown(event);
    expect(onSend).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });

  it("Enter while an IME composes confirms the composition, never sends", () => {
    const { state, onSend } = composer();
    const { event, preventDefault } = key({ key: "Enter", isComposing: true });
    state.onKeyDown(event);
    expect(onSend).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
    expect(isSendKey({ key: "Enter", shiftKey: false, nativeEvent: { isComposing: true } })).toBe(false);
  });

  it("never sends whitespace or while unavailable", () => {
    for (const options of [{ value: "   " }, { unavailable: "Loading the model…" }]) {
      const { state, onSend } = composer(options);
      state.onKeyDown(key({ key: "Enter" }).event);
      state.send();
      expect(onSend).not.toHaveBeenCalled();
      expect(state.canSend).toBe(false);
    }
  });

  it("the quote chips' keydown runs first and can take the key", () => {
    const { state, onSend } = composer({ onQuoteKeyDown: () => true });
    state.onKeyDown(key({ key: "Enter" }).event);
    expect(onSend).not.toHaveBeenCalled();
  });

  it("while a run streams the main button is Stop, Enter does not send, and stop() stops", () => {
    const { state, onSend, onStop } = composer({ streaming: true });
    expect(state.showStop).toBe(true);
    expect(state.canSend).toBe(false);
    state.onKeyDown(key({ key: "Enter" }).event);
    expect(onSend).not.toHaveBeenCalled();
    state.stop();
    expect(onStop).toHaveBeenCalledOnce();
  });

  it("while a question waits, text turns Stop back into Send and Enter sends it", () => {
    const { state, onSend } = composer({ streaming: true, awaitingAnswer: true });
    expect(state.awaitingAnswer).toBe(true);
    expect(state.showStop).toBe(false);
    state.onKeyDown(key({ key: "Enter" }).event);
    expect(onSend).toHaveBeenCalledWith("hello");
    expect(composer({ streaming: true, awaitingAnswer: true, value: "" }).state.showStop).toBe(true);
  });

  it("with voice, an empty box shows the voice control instead of Send; a session hides the box", () => {
    expect(composer({ value: "", hasVoice: true }).state).toMatchObject({ showVoice: true, showAction: false });
    expect(composer({ hasVoice: true }).state).toMatchObject({ showVoice: false, showAction: true });
    expect(composer({ hasVoice: true, voiceActive: true }).state).toMatchObject({ talking: true, showVoice: true, showAction: false });
  });

  it("send(event) prevents the form's own submit", () => {
    const { state, onSend } = composer();
    const preventDefault = vi.fn();
    state.send({ preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(onSend).toHaveBeenCalledWith("hello");
  });
});
