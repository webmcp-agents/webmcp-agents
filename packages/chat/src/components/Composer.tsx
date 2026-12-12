import { type FormEvent, type KeyboardEvent, type ReactNode, type RefObject, useId } from "react";
import { slotProps, useChatContext, usePart } from "../customize/context";
import { Icon } from "./icons";

/** Props of the composer. */
export interface ComposerProps {
  inputRef: RefObject<HTMLTextAreaElement | null>;
  streaming: boolean;
  /** A catalog component waits for the person while `streaming`: Send stays usable (it answers the question `cancel`). */
  awaitingAnswer?: boolean;
  /** Why the composer is disabled (the adapter isn't ready), already in the page's language, or null. */
  unavailable: string | null;
  /** Controlled draft (so restore can put the dropped user text back). */
  value: string;
  onChange(text: string): void;
  /** Return `false` when the text wasn't sent (a restore is under way): the composer keeps it. */
  onSend(text: string): boolean;
  onStop(): void;
  /** The microphone button (dictation), placed before Send. Default: none. */
  mic?: ReactNode;
  /**
   * The voice-mode control. With an empty message box it takes Send's place as the main button (talking is the next
   * thing to do); once there is text, Send is back. While a session runs it stays, beside Send when there is text.
   */
  voice?: ReactNode;
  /**
   * A voice session runs: the row is the voice control alone (its orb, state, mute and End); the message box, the
   * microphone and Send come back when it ends.
   */
  voiceActive?: boolean;
  /** The dictation model's download card, above the message box while it is offered or downloading. */
  download?: ReactNode;
  /** The pending quote chips (`QuoteChips`, with `textSelection`), above the message box. Default: none. */
  quotes?: ReactNode;
  /** Called first in the message box's keydown (Backspace removes the last chip); `true` when it handled the key. */
  onQuoteKeyDown?(e: KeyboardEvent<HTMLTextAreaElement>): boolean;
}

/** The message box with Send (Stop while a run streams). `components.Composer` replaces it. */
export function Composer({
  inputRef,
  streaming,
  awaitingAnswer = false,
  unavailable,
  value,
  onChange,
  onSend,
  onStop,
  mic,
  voice,
  voiceActive = false,
  download,
  quotes,
  onQuoteKeyDown,
}: ComposerProps) {
  const ctx = useChatContext();
  const part = usePart();
  const { t } = ctx;
  const hintId = useId();

  function submit(e?: FormEvent) {
    e?.preventDefault();
    // while a question waits the person may write instead (R-UI-4): the session answers it `cancel`, then sends
    if ((streaming && !awaitingAnswer) || unavailable || !value.trim()) return;
    if (onSend(value)) onChange("");
  }

  const Custom = ctx.components.Composer;
  if (Custom) {
    return (
      <Custom
        {...slotProps(ctx, "composer", "wa-chat__composer")}
        value={value}
        setValue={onChange}
        send={() => submit()}
        stop={onStop}
        busy={streaming}
        awaitingAnswer={streaming && awaitingAnswer}
        unavailable={unavailable}
        inputRef={inputRef}
        mic={mic}
        voice={voice}
        voiceActive={voiceActive}
        download={download}
        quotes={quotes}
        onQuoteKeyDown={onQuoteKeyDown}
      />
    );
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (onQuoteKeyDown?.(e)) return;
    // Enter sends, Shift+Enter is a newline; never while an IME is composing.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
  }

  // ---------- the main button: voice mode with an empty box, Send (Stop while a run streams) otherwise ----------
  const hasText = !!value.trim();
  const talking = voiceActive && !!voice;
  const showVoice = !!voice && (talking || (!hasText && !streaming));
  const showAction = !talking && !showVoice;

  return (
    <form {...part("composer", "wa-chat__composer")} data-busy={streaming || undefined} onSubmit={submit}>
      {unavailable && (
        <p id={hintId} {...part("status", "wa-chat__offline")}>
          {unavailable}
        </p>
      )}
      {download}
      {quotes}
      <div
        {...part("field", "wa-chat__field")}
        data-voice-primary={(showVoice && !talking) || undefined}
        data-voice-active={talking || undefined}
      >
        <textarea
          hidden={talking}
          {...part("input")}
          ref={inputRef}
          rows={1}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={t("composer.placeholder")}
          aria-label={t("composer.label")}
          aria-describedby={unavailable ? hintId : undefined}
          disabled={!!unavailable}
        />
        {!talking && mic}
        {showVoice && voice}
        {showAction &&
          (streaming && !(awaitingAnswer && hasText) ? (
            <button type="button" {...part("stop", "wa-chat__send")} onClick={onStop} aria-label={t("composer.stop")}>
              <Icon name="stop" />
            </button>
          ) : (
            <button type="submit" {...part("send", "wa-chat__send")} aria-label={t("composer.send")} disabled={!!unavailable || !hasText}>
              <Icon name="send" />
            </button>
          ))}
      </div>
    </form>
  );
}
