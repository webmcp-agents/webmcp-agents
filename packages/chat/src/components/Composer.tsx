import type { KeyboardEvent, ReactNode, RefObject } from "react";
import { slotProps, useChatContext, usePart } from "../customize/context";
import { type ComposerState, useComposer } from "../hooks/use-composer";
import { cn } from "../primitives/cn";
import { InputGroup, InputGroupButton, InputGroupTextarea } from "../primitives/input-group";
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

/**
 * The composer's slot (design D8): calls `useComposer` once, then renders `components.Composer` with the state mapped
 * onto its props when the page replaced it, else the built-in `ComposerView`.
 */
export function Composer(props: ComposerProps) {
  const ctx = useChatContext();
  const state = useComposer({
    value: props.value,
    onChange: props.onChange,
    onSend: props.onSend,
    onStop: props.onStop,
    streaming: props.streaming,
    awaitingAnswer: props.awaitingAnswer,
    unavailable: props.unavailable,
    hasVoice: !!props.voice,
    voiceActive: props.voiceActive,
    onQuoteKeyDown: props.onQuoteKeyDown,
  });

  const Custom = ctx.components.Composer;
  if (Custom) {
    return (
      <Custom
        {...slotProps(ctx, "composer", "wa-chat__composer")}
        value={state.value}
        setValue={state.setValue}
        send={() => state.send()}
        stop={state.stop}
        busy={state.busy}
        awaitingAnswer={state.awaitingAnswer}
        unavailable={state.unavailable}
        inputRef={props.inputRef}
        mic={props.mic}
        voice={props.voice}
        voiceActive={props.voiceActive}
        download={props.download}
        quotes={props.quotes}
        onQuoteKeyDown={props.onQuoteKeyDown}
      />
    );
  }
  return (
    <ComposerView
      {...state}
      inputRef={props.inputRef}
      mic={props.mic}
      voice={props.voice}
      download={props.download}
      quotes={props.quotes}
    />
  );
}

/** Props of `ComposerView`: the hook's state plus the nodes and the ref the shell hands down. */
export type ComposerViewProps = ComposerState & Pick<ComposerProps, "inputRef" | "mic" | "voice" | "download" | "quotes">;

/**
 * The built-in composer, markup only: an input group (the pill) holding the message box, the microphone, and the main
 * button (voice mode with an empty box, Send, or Stop while a run streams).
 */
export function ComposerView({
  inputRef,
  mic,
  voice,
  download,
  quotes,
  value,
  setValue,
  send,
  stop,
  onKeyDown,
  busy,
  awaitingAnswer,
  unavailable,
  canSend,
  showStop,
  talking,
  showVoice,
  showAction,
  hintId,
}: ComposerViewProps) {
  const { t } = useChatContext();
  const part = usePart();
  const field = part("field", "wa-chat__field");
  const status = part("status", "wa-chat__offline");
  const input = part("input");
  const stopPart = part("stop", "wa-chat__send");
  const sendPart = part("send", "wa-chat__send");
  const mainButton =
    "wa:size-input-min wa:rounded-send wa:pointer-coarse:size-target-coarse wa:aria-disabled:cursor-not-allowed wa:aria-disabled:bg-disabled wa:aria-disabled:text-disabled-foreground wa:aria-disabled:data-hovered:bg-disabled wa:aria-disabled:data-pressed:bg-disabled";

  return (
    <form {...part("composer", "wa-chat__composer")} data-busy={busy || undefined} onSubmit={send}>
      {unavailable && (
        <p id={hintId} {...status} className={cn("wa:m-0 wa:text-small wa:text-muted-foreground", status.className)}>
          {unavailable}
        </p>
      )}
      {download}
      {quotes}
      <InputGroup
        {...field}
        className={cn(
          "wa:flex-row wa:items-end wa:gap-1 wa:p-1 wa:data-disabled:bg-muted wa:data-voice-active:items-center",
          field.className,
        )}
        focusRing
        isDisabled={!!unavailable}
        data-voice-primary={(showVoice && !talking) || undefined}
        data-voice-active={talking || undefined}
      >
        <InputGroupTextarea
          {...input}
          className={cn("wa:px-md wa:py-md", input.className)}
          hidden={talking}
          ref={inputRef}
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
          // not ready: still focusable (a disabled box can't be reached to hear why), the reason as its placeholder and
          // description (UX review S8); a waiting question says so (C2)
          placeholder={unavailable ?? t(awaitingAnswer ? "composer.placeholderAnswer" : "composer.placeholder")}
          aria-label={t("composer.label")}
          aria-describedby={unavailable ? hintId : undefined}
          aria-disabled={unavailable ? true : undefined}
          readOnly={!!unavailable}
        />
        {!talking && mic}
        {showVoice && voice}
        {showAction &&
          (showStop ? (
            <InputGroupButton
              {...stopPart}
              className={cn(mainButton, stopPart.className)}
              variant="default"
              onPress={stop}
              aria-label={t("composer.stop")}
            >
              <Icon name="stop" />
            </InputGroupButton>
          ) : (
            <InputGroupButton
              {...sendPart}
              className={cn(mainButton, sendPart.className)}
              variant="default"
              type="submit"
              aria-label={t("composer.send")}
              // never `disabled`: Stop turns into this same button when a run ends, and a disabled button drops the
              // focus to <body> (UX review M4); `send` ignores a press it cannot act on
              aria-disabled={canSend ? undefined : true}
            >
              <Icon name="send" />
            </InputGroupButton>
          ))}
      </InputGroup>
    </form>
  );
}
