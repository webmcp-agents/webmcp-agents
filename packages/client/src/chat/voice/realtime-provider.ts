/**
 * The realtime provider packages the chat can load for the server's voice mode (D13, R-VOICE-1): one literal
 * `import()` per known provider, so a bundler sees each one (a package the app has not installed resolves to a module
 * that throws when loaded, as an optional peer does). The only browser file of the chat that may name a provider SDK
 * (biome.json): the realtime model holds no key, the server mints the session's credential.
 */
import type { Experimental_RealtimeModel } from "ai";

/** A provider whose realtime model the chat can build: the package to install and the model, once loaded. */
export interface RealtimeProvider {
  /** The npm package the app installs for it. */
  package: string;
  /** The provider's realtime model, built from the package (loaded here, on the person's press). */
  model(): Promise<Experimental_RealtimeModel>;
}

/**
 * The model id the browser's model is built with. The server's `/realtime` route mints the credential for its own
 * `voice.realtime.model` and sets the session there; the browser's model only connects with that credential.
 */
const MODEL = { openai: "gpt-realtime", google: "gemini-live-2.5-flash-preview" } as const;

/** The providers by the manifest's `realtime.provider`. Mutable for tests (a package missing). */
export const REALTIME_PROVIDERS: Record<string, RealtimeProvider> = {
  openai: {
    package: "@ai-sdk/openai",
    model: async () => (await import("@ai-sdk/openai")).openai.experimental_realtime(MODEL.openai),
  },
  google: {
    package: "@ai-sdk/google",
    model: async () => (await import("@ai-sdk/google")).google.experimental_realtime(MODEL.google),
  },
};

/** The sentence the console says when the provider's package is not installed (R-VOICE-1). */
export const missingProviderMessage = (provider: string, pkg: string): string =>
  `[webmcp-agents] realtime voice uses provider "${provider}": install ${pkg}.`;
