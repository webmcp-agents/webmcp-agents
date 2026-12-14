/**
 * The looks the microphone, read-aloud and voice-mode buttons share (design D20, UX review V6): one set of states from
 * the state tokens, so the three read as one family. Pressed is the button's own active colour as a tint (each keeps
 * its token: `color.micActive`, `color.readAloudActive`, `color.danger` for mute); busy is the accent pulse ring (still
 * under reduced motion); disabled (`aria-disabled`: the button stays focusable and says why when pressed) is the
 * disabled ink with a `not-allowed` cursor and no hover. Hit areas are 32 px or more, 44 px under a coarse pointer
 * (UX review S3, V4). Class lists only: written whole, so the stylesheet build sees them.
 */

/** Every voice toggle: the busy ring, the disabled look, and a 44 px hit area under a coarse pointer. */
export const VOICE_BUTTON =
  "wa:relative wa:rounded-pill wa:pointer-coarse:size-target-coarse wa:aria-busy:animate-pulse wa:motion-reduce:animate-none wa:aria-disabled:cursor-not-allowed wa:aria-disabled:text-disabled-subtle-foreground wa:aria-disabled:data-hovered:bg-transparent";

/** The microphone's pressed look (listening, finishing). */
export const MIC_PRESSED = "wa:aria-pressed:bg-mic-active/12 wa:aria-pressed:text-mic-active";

/** Read-aloud's pressed look (preparing, playing). */
export const READ_PRESSED = "wa:aria-pressed:bg-read-aloud-active/12 wa:aria-pressed:text-read-aloud-active";

/** Mute's pressed look (muted). */
export const MUTE_PRESSED = "wa:aria-pressed:bg-destructive/12 wa:aria-pressed:text-destructive";

/**
 * A level ring around a round button: hidden until `LEVEL_RING_ON` is added; it grows and brightens with the level
 * (the `--wa-chat-level-*` properties the hook puts on it read `--wa-chat-mic-level`), and holds still under reduced
 * motion. Pair it with a ring colour (`wa:ring-mic-level`).
 */
export const LEVEL_RING =
  "wa:pointer-events-none wa:absolute wa:-inset-border wa:rounded-pill wa:ring-(length:--wa-chat--size-focus-ring) wa:opacity-0 wa:scale-(--wa-chat-level-scale) wa:transition-all wa:ease-linear wa:motion-reduce:scale-100 wa:motion-reduce:transition-none";

/** The level ring while the voice is heard. */
export const LEVEL_RING_ON = "wa:opacity-(--wa-chat-level-opacity) wa:motion-reduce:opacity-100";

/** Why the last press failed, as a small bubble above the button (`role="alert"`). */
export const VOICE_STATUS =
  "wa:absolute wa:bottom-full wa:end-0 wa:mb-sm wa:w-max wa:max-w-status-max wa:rounded-control wa:bg-error-background wa:px-md wa:py-sm wa:text-small wa:text-destructive";
