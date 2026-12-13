/** Small line icons, hidden from assistive tech (their buttons are named). `components.Icon` replaces them all. */
import type { ReactNode } from "react";
import { useChatContext } from "../customize/context";
import type { IconName } from "../customize/types";

const DRAWINGS: Record<IconName, { size: number; body: ReactNode }> = {
  chat: { size: 22, body: <path d="M4 5h16v11H9l-5 4z" /> },
  close: { size: 18, body: <path d="M6 6l12 12M18 6 6 18" /> },
  send: { size: 18, body: <path d="M5 12h13M13 6l6 6-6 6" /> },
  stop: { size: 18, body: <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none" /> },
  reset: { size: 18, body: <path d="M4 12a8 8 0 1 0 3-6.2M4 4v4h4" /> },
  down: { size: 16, body: <path d="M12 5v14M6 13l6 6 6-6" /> },
  /** Rewind the conversation to before a user message. */
  restore: {
    size: 14,
    body: (
      <>
        <path d="M9 14 4 9l5-5" />
        <path d="M4 9h10a5 5 0 0 1 0 10h-1" />
      </>
    ),
  },
  /** Confirm a restore. */
  check: { size: 14, body: <path d="m5 12 5 5 9-10" /> },
  /** Cancel a restore (the small sibling of `close`). */
  cancel: { size: 14, body: <path d="M6 6l12 12M18 6 6 18" /> },
  /** Dictate into the message box. */
  mic: {
    size: 18,
    body: (
      <>
        <rect x="9" y="2" width="6" height="12" rx="3" />
        <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
        <path d="M12 18v4" />
      </>
    ),
  },
  /** The microphone muted (voice mode). */
  micOff: {
    size: 18,
    body: (
      <>
        <path d="M15 9.3V5a3 3 0 0 0-5.7-1.3M9 9v2a3 3 0 0 0 5.1 2.1" />
        <path d="M19 10v1a7 7 0 0 1-.9 3.4M5 10v1a7 7 0 0 0 11.2 5.6" />
        <path d="M12 18v4M3 3l18 18" />
      </>
    ),
  },
  /** Talk with the agent (voice mode): a waveform. */
  voice: { size: 18, body: <path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4" /> },
  /** End voice mode, like ending a call: a receiver laid down. */
  hangUp: {
    size: 18,
    body: (
      <path d="M3.5 14.2c4.8-4.3 12.2-4.3 17 0 .6.5.6 1.4 0 2l-1.6 1.5c-.5.5-1.3.5-1.8.1l-1.9-1.5a1.3 1.3 0 0 1-.5-1.1l.1-1.6a10.3 10.3 0 0 0-5.6 0l.1 1.6c0 .4-.2.8-.5 1.1l-1.9 1.5c-.5.4-1.3.4-1.8-.1l-1.6-1.5c-.6-.6-.6-1.5 0-2z" />
    ),
  },
  /** Quote the selected page text in the chat. */
  quote: { size: 16, body: <path d="M7 7H4v5h3l-1 4M16 7h-3v5h3l-1 4" /> },
  /** Read a reply aloud. */
  speaker: {
    size: 16,
    body: (
      <>
        <path d="M4 9v6h4l5 4V5L8 9z" />
        <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
      </>
    ),
  },
  /** A select's trigger, a menu that opens downward. */
  chevronDown: { size: 16, body: <path d="m6 9 6 6 6-6" /> },
  /** A row that opens (a step of a reply); it turns a quarter when the row is open. Mirrored in RTL. */
  chevronRight: { size: 16, body: <path d="m9 6 6 6-6 6" /> },
  /** Work under way: an open arc the spinner turns (still under reduced motion). */
  spinner: { size: 16, body: <path d="M21 12a9 9 0 1 1-6.2-8.56" /> },
  /** Copy a code block. */
  copy: {
    size: 14,
    body: (
      <>
        <rect x="9" y="9" width="12" height="12" rx="2" />
        <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
      </>
    ),
  },
  /** Search in a list. */
  search: {
    size: 16,
    body: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
  },
  /** A warning or an error notice. */
  alert: {
    size: 16,
    body: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 8v5M12 16h.01" />
      </>
    ),
  },
  /** An information notice. */
  info: {
    size: 16,
    body: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 11v5M12 8h.01" />
      </>
    ),
  },
};

/** A built-in icon, drawn as an `icon` part. In RTL, the arrows that point along the line are mirrored. */
function BuiltInIcon({ name, size }: { name: IconName; size?: number }) {
  const { dir } = useChatContext();
  const drawing = DRAWINGS[name];
  const px = size ?? drawing.size;
  const mirror = dir === "rtl" && (name === "send" || name === "restore" || name === "chevronRight");
  return (
    <svg
      data-wa-part="icon"
      data-icon={name}
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      style={mirror ? { transform: "scaleX(-1)" } : undefined}
    >
      {drawing.body}
    </svg>
  );
}

/** The icon `name`: the page's `components.Icon` when it gave one, else the built-in drawing. */
export function Icon({ name, size }: { name: IconName; size?: number }) {
  const { components } = useChatContext();
  const Custom = components.Icon;
  return Custom ? <Custom name={name} size={size} /> : <BuiltInIcon name={name} size={size} />;
}
