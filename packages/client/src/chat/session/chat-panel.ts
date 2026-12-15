/**
 * The chat panel's open state, shared with the rest of the app: `<AgentChat>` publishes its state here while mounted,
 * and `useChatPanel()` reads and changes it from any component, so a menu item, a header button or a shortcut can
 * open the chat without the launcher (`launcher={false}`) or beside it.
 */
import { useSyncExternalStore } from "react";

/** What a mounted chat publishes: whether it is open, and how to change that (the chat's own focus rules apply). */
interface PublishedPanel {
  open: boolean;
  setOpen(open: boolean): void;
}

/** The chat panel, as `useChatPanel()` gives it. */
export interface ChatPanel {
  /** Whether an `<AgentChat>` is mounted. Before it mounts (or after it unmounts) the functions do nothing. */
  mounted: boolean;
  /** Whether the panel is open. */
  open: boolean;
  /** Open (`true`) or close (`false`) the panel. Closing returns focus to the control that opened it. */
  setOpen(open: boolean): void;
  /** Open the panel when it is closed, close it when it is open. */
  toggle(): void;
}

// the chats mounted on the page, by id, in mount order: the last one mounted is the one the hook drives
const panels = new Map<string, PublishedPanel>();
const listeners = new Set<() => void>();

const current = (): PublishedPanel | undefined => [...panels.values()].at(-1);

const setOpen = (open: boolean): void => current()?.setOpen(open);
const toggle = (): void => {
  const panel = current();
  panel?.setOpen(!panel.open);
};

const CLOSED: ChatPanel = { mounted: false, open: false, setOpen, toggle };
let snapshot: ChatPanel = CLOSED;

function changed(): void {
  const panel = current();
  const next = panel ? { mounted: true, open: panel.open } : CLOSED;
  if (next.mounted === snapshot.mounted && next.open === snapshot.open) return;
  snapshot = panel ? { mounted: true, open: panel.open, setOpen, toggle } : CLOSED;
  for (const listener of listeners) listener();
}

/** Publish a mounted chat's state under its `id` (again on every change); `null` when it unmounts. Internal. */
export function publishChatPanel(id: string, panel: PublishedPanel | null): void {
  if (panel) panels.set(id, panel);
  else panels.delete(id);
  changed();
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const read = (): ChatPanel => snapshot;
const readOnServer = (): ChatPanel => CLOSED;

/**
 * Open, close or toggle the page's `<AgentChat>` from any component: a header button, a menu item, a keyboard
 * shortcut. Pair it with `<AgentChat launcher={false} />` to drop the chat's own button. With several chats mounted,
 * it drives the one mounted last.
 *
 * @example
 * const chat = useChatPanel();
 * <button onClick={chat.toggle} aria-expanded={chat.open}>Ask the assistant</button>
 */
export function useChatPanel(): ChatPanel {
  return useSyncExternalStore(subscribe, read, readOnServer);
}
