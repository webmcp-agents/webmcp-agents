/**
 * What the built-in catalog components share: the chat's customization (strings, parts), a titled group, the line
 * that says what the person answered (a polite live region, so the answer is announced once when it is given), and
 * a link that obeys the URL rule.
 *
 * Every value the model supplied is rendered as a React text child or a plain attribute: never as HTML (D15).
 */
import { type ReactNode, useEffect, useRef } from "react";
import { SR_ONLY, useChatContext, usePart } from "../../customize/context";
import type { ChatComponentResult, ChatComponentState } from "../types";
import { linkProps, type SafeUrl, safeUrl } from "../url";

/** The chat's translate function and part attributes (English and no overrides outside a chat). */
export function useUI() {
  const ctx = useChatContext();
  return { t: ctx.t, part: usePart(), unstyled: ctx.unstyled };
}

/** An element id derived from the call's id (call ids are tool-call ids: letters, digits, `_` and `-`). */
export const domId = (callId: string, suffix: string): string => `wa-ui-${callId.replace(/[^\w-]/g, "_")}-${suffix}`;

/**
 * A titled group: the question or title is its accessible name (R-UI-11). `title` may be absent (a list without a
 * title): the group is then named by the catalog's `ui.untitled`.
 */
export function Group({
  callId,
  title,
  state,
  children,
}: {
  callId: string;
  title?: string;
  state: ChatComponentState;
  children: ReactNode;
}) {
  const { t, part } = useUI();
  const titleId = domId(callId, "title");
  return (
    // biome-ignore lint/a11y/useSemanticElements: a labelled wrapper around any component, some with their own fieldset; a <fieldset> here would add its UA box (border, padding, min-inline-size)
    <div
      {...part("uiGroup", "wa-chat__ui-group")}
      role="group"
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : t("ui.untitled")}
      // a call not yet waiting: its controls are disabled, and assistive tech hears that it is not ready
      aria-busy={state === "pending" || undefined}
      data-state={state}
    >
      {title && (
        <p {...part("uiTitle", "wa-chat__ui-title")} id={titleId}>
          {title}
        </p>
      )}
      {children}
    </div>
  );
}

/** Plain text with paragraph breaks, like the chat's `Text`: never HTML. */
export function Paragraphs({ text }: { text?: string }) {
  const { part } = useUI();
  if (!text?.trim()) return null;
  return (
    <>
      {text
        .split(/\n{2,}/)
        .filter((p) => p.trim())
        .map((p, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs of one fixed text
          <p key={i} {...part("uiText", "wa-chat__ui-text")}>
            {p}
          </p>
        ))}
    </>
  );
}

/**
 * The line under a component that says how it ended: the answer (`answered`, given as words by the component),
 * "declined", or "skipped". A polite live region from the first render, so the change is read once.
 *
 * When the person answers, the control they used goes away or is disabled, and focus would fall to the page's
 * `<body>`. The note takes it instead (R-UI-11), only when focus was in the component or already lost: an answer
 * never pulls focus from the composer or the page.
 */
export function AnswerNote({
  state,
  result,
  answered,
}: {
  state: ChatComponentState;
  result?: ChatComponentResult;
  /** The accepted answer in words (an option's label, a form's values). */
  answered?: string;
}) {
  const { t, part } = useUI();
  const note = useRef<HTMLParagraphElement>(null);
  const before = useRef(state);
  useEffect(() => {
    const was = before.current;
    before.current = state;
    if (state !== "answered" || (was !== "waiting" && was !== "pending")) return;
    const el = note.current;
    const active = el?.ownerDocument.activeElement;
    const root = el?.closest('[data-wa-part="uiComponent"]') ?? el?.parentElement;
    const lost = !active || active === el?.ownerDocument.body || (active as HTMLButtonElement).disabled === true;
    if (el && (lost || root?.contains(active))) el.focus();
  }, [state]);
  let text = "";
  if (state === "dismissed") text = t("ui.dismissed");
  else if (state === "answered" && result?.outcome === "decline") text = t("ui.declined");
  else if (state === "answered") text = answered ? t("ui.answered", { answer: answered }) : t("ui.confirmed");
  return (
    <p
      ref={note}
      {...part("uiStatus", "wa-chat__ui-status")}
      role="status"
      tabIndex={-1}
      data-outcome={state === "answered" ? result?.outcome : state}
    >
      {text}
    </p>
  );
}

/** A link that obeys the URL rule: `children` alone when `url` may not be used. External links open in a new tab. */
export function SafeLink({
  url,
  children,
  onClick,
  answer,
}: {
  url: unknown;
  children: ReactNode;
  onClick?: () => void;
  /** The `data-answer` of a link that also answers the call (the testing kit's `user.answer` clicks by it). */
  answer?: string;
}) {
  const { t, part, unstyled } = useUI();
  const safe = safeUrl(url);
  if (!safe) return <>{children}</>;
  return (
    <a {...part("uiLink", "wa-chat__ui-link")} {...linkProps(safe)} href={safe.href} data-answer={answer} onClick={onClick}>
      {children}
      {safe.external && <span {...part("uiHint", "wa-chat__sr", unstyled ? SR_ONLY : undefined)}>{` (${t("ui.opensInNewTab")})`}</span>}
    </a>
  );
}

/** An image that obeys the URL rule (nothing when it may not be used). Decorative unless `alt` says otherwise. */
export function SafeImage({ url, alt }: { url: unknown; alt?: string }) {
  const { part } = useUI();
  const safe: SafeUrl | undefined = safeUrl(url);
  if (!safe) return null;
  return <img {...part("uiImage", "wa-chat__ui-image")} src={safe.href} alt={alt ?? ""} loading="lazy" referrerPolicy="no-referrer" />;
}

/** The result's value as text, for a component whose answer is an id it can't name. */
export function valueText(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(valueText).join(", ");
  return JSON.stringify(value);
}
