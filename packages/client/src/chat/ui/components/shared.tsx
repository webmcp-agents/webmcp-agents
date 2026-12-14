/**
 * What the built-in catalog components share, as markup: a titled group, paragraphs, the line that says what the
 * person answered (a polite live region, so the answer is announced once when it is given), and a link and an image
 * that obey the URL rule. Their logic is `../hooks/use-shared.ts` (design D7).
 *
 * Every value the model supplied is rendered as a React text child or a plain attribute: never as HTML (D15). Model
 * text gets `dir="auto"`, so a line in another script lays out in its own direction (K4).
 */
import type { ReactNode } from "react";
import { SR_ONLY } from "../../customize/context";
import { cn } from "../../primitives/cn";
import { SR_ONLY_CLASS } from "../../primitives/sr-only";
import { Spinner } from "../../primitives/spinner";
import type { ChatComponentResult, ChatComponentState } from "../types";
import { linkProps, type SafeUrl, safeUrl } from "../url";
import { type AnswerNoteState, domId, paragraphs, useAnswerNote, useUI } from "../hooks/use-shared";

export { useUI } from "../hooks/use-shared";

/** The card every catalog component sits in (the `uiGroup` part). */
export const GROUP_CLASS =
  "wa:m-0 wa:grid wa:min-w-0 wa:gap-md wa:rounded-card wa:border wa:border-tool-border wa:bg-tool wa:px-xl wa:py-lg wa:text-small";

/** A component's title or question (the `uiTitle` part). */
export const TITLE_CLASS = "wa:m-0 wa:flex wa:items-center wa:gap-xs wa:p-0 wa:text-sm wa:font-semibold wa:wrap-anywhere";

/** A muted line: hints, meta, subtitles. */
export const HINT_CLASS = "wa:m-0 wa:text-xs wa:text-muted-foreground";

/** The row of buttons under a component (the `uiActions` part). */
export const ACTIONS_CLASS = "wa:flex wa:flex-wrap wa:gap-md";

/** A spinner beside the title while the call is not ready yet (K8); `aria-busy` says it to assistive tech. */
export function PendingSpinner({ state }: { state: ChatComponentState }) {
  return state === "pending" ? <Spinner className="wa:text-muted-foreground" /> : null;
}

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
  /** The call's id, for the title's element id. */
  callId: string;
  /** The question or title, the group's name. */
  title?: string;
  /** The call's state, written as `data-state`. */
  state: ChatComponentState;
  /** The component's body. */
  children: ReactNode;
}) {
  const { t, part } = useUI();
  const titleId = domId(callId, "title");
  const group = part("uiGroup", "wa-chat__ui-group");
  const heading = part("uiTitle", "wa-chat__ui-title");
  return (
    // biome-ignore lint/a11y/useSemanticElements: a labelled wrapper around any component, some with their own fieldset; a <fieldset> here would add its UA box (border, padding, min-inline-size)
    <div
      {...group}
      className={cn(GROUP_CLASS, group.className)}
      role="group"
      aria-labelledby={title ? titleId : undefined}
      aria-label={title ? undefined : t("ui.untitled")}
      // a call not yet waiting: its controls are disabled, and assistive tech hears that it is not ready
      aria-busy={state === "pending" || undefined}
      data-state={state}
    >
      {title ? (
        <p {...heading} className={cn(TITLE_CLASS, heading.className)} id={titleId} dir="auto">
          {title}
          <PendingSpinner state={state} />
        </p>
      ) : (
        <PendingSpinner state={state} />
      )}
      {children}
    </div>
  );
}

/** Plain text with paragraph breaks, like the chat's `Text`: never HTML. */
export function Paragraphs({ text }: { /** The model's text; blank lines split paragraphs. */ text?: string }) {
  const { part } = useUI();
  const p = part("uiText", "wa-chat__ui-text");
  return (
    <>
      {paragraphs(text).map((line, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: paragraphs of one fixed text
        <p key={i} {...p} className={cn("wa:m-0 wa:whitespace-pre-wrap wa:wrap-anywhere", p.className)} dir="auto">
          {line}
        </p>
      ))}
    </>
  );
}

/** The answer note's markup, from {@link useAnswerNote}'s state. */
function AnswerNoteView({ note: { ref, text, outcome } }: { note: AnswerNoteState }) {
  const { part } = useUI();
  const p = part("uiStatus", "wa-chat__ui-status");
  return (
    <p
      ref={ref}
      {...p}
      className={cn(
        "wa:m-0 wa:rounded-xs wa:text-xs wa:text-muted-foreground wa:outline-none wa:empty:hidden wa:focus-visible:focus-ring wa:data-[outcome=decline]:italic wa:data-[outcome=dismissed]:italic",
        p.className,
      )}
      role="status"
      tabIndex={-1}
      dir="auto"
      data-outcome={outcome}
    >
      {text}
    </p>
  );
}

/**
 * The line under a component that says how it ended: the answer (`answered`, given as words by the component),
 * "declined", or "skipped". A polite live region from the first render, so the change is read once; it takes focus
 * when the answer removed the control the person used (`useAnswerNote`).
 */
export function AnswerNote({
  state,
  result,
  answered,
}: {
  /** The call's state. */
  state: ChatComponentState;
  /** How it was answered. */
  result?: ChatComponentResult;
  /** The accepted answer in words (an option's label, a form's values). */
  answered?: string;
}) {
  return <AnswerNoteView note={useAnswerNote({ state, result, answered })} />;
}

/** The classes of a link in a component. */
export const LINK_CLASS =
  "wa:rounded-xs wa:text-link wa:underline wa:underline-offset-2 wa:outline-none wa:hover:text-link-hover wa:active:text-link-pressed wa:focus-visible:focus-ring";

/** A link that obeys the URL rule: `children` alone when `url` may not be used. External links open in a new tab. */
export function SafeLink({
  url,
  children,
  onClick,
  answer,
  className,
}: {
  /** The model's URL; anything but http(s) or a path on this site renders `children` alone. */
  url: unknown;
  /** The link's content. */
  children: ReactNode;
  /** Called on a click (a card action that also answers the call). */
  onClick?: () => void;
  /** The `data-answer` of a link that also answers the call (the testing kit's `user.answer` clicks by it). */
  answer?: string;
  /** Extra classes, after the link's own. */
  className?: string;
}) {
  const { t, part, unstyled } = useUI();
  const safe = safeUrl(url);
  if (!safe) return <>{children}</>;
  const link = part("uiLink", "wa-chat__ui-link");
  const hint = part("uiHint", "wa-chat__sr", unstyled ? SR_ONLY : undefined);
  return (
    <a
      {...link}
      className={cn(LINK_CLASS, className, link.className)}
      {...linkProps(safe)}
      href={safe.href}
      data-answer={answer}
      onClick={onClick}
    >
      {children}
      {safe.external && <span {...hint} className={cn(SR_ONLY_CLASS, hint.className)}>{` (${t("ui.opensInNewTab")})`}</span>}
    </a>
  );
}

/** An image that obeys the URL rule (nothing when it may not be used). Decorative unless `alt` says otherwise. */
export function SafeImage({
  url,
  alt,
  className,
}: {
  /** The model's image URL (same rule as links). */
  url: unknown;
  /** What it shows; empty (decorative) by default. */
  alt?: string;
  /** Extra classes (a thumbnail's size). */
  className?: string;
}) {
  const { part } = useUI();
  const safe: SafeUrl | undefined = safeUrl(url);
  if (!safe) return null;
  const image = part("uiImage", "wa-chat__ui-image");
  return (
    <img
      {...image}
      className={cn("wa:block wa:h-auto wa:max-w-full wa:rounded-control", className, image.className)}
      src={safe.href}
      alt={alt ?? ""}
      loading="lazy"
      referrerPolicy="no-referrer"
    />
  );
}

/** Label / value pairs as a description list (`show_details`, a card's facts): the label column is two fifths wide. */
export function Details({ items }: { /** The pairs, in order. */ items: readonly { label: string; value: string }[] }) {
  const { part } = useUI();
  const list = part("uiDetails", "wa-chat__ui-details");
  return (
    <dl {...list} className={cn("wa:m-0 wa:grid wa:gap-xs", list.className)}>
      {items.map((item, i) => {
        const row = part("uiDetail", "wa-chat__ui-detail");
        const term = part("uiTerm");
        const value = part("uiValue");
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed once shown
          <div key={i} {...row} className={cn("wa:flex wa:min-w-0 wa:gap-xl", row.className)}>
            <dt {...term} className={cn("wa:w-2/5 wa:shrink-0 wa:text-muted-foreground wa:wrap-anywhere", term.className)} dir="auto">
              {item.label}
            </dt>
            <dd {...value} className={cn("wa:m-0 wa:min-w-0 wa:flex-1 wa:wrap-anywhere", value.className)} dir="auto">
              {item.value}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
