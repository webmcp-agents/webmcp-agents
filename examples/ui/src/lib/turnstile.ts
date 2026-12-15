/**
 * The examples' answer to the agent server's session challenge: `<WebAgentsProvider challenge={turnstileChallenge}>`.
 * The server's `session.challenge` (api/agents) publishes Cloudflare Turnstile's site key in its manifest and checks the
 * token with its secret; the provider calls this only when the server asks, with that public part. Cloudflare's script
 * is injected then (never bundled: Cloudflare updates it), the widget is invisible unless Cloudflare wants a click, and
 * it is removed once it has answered. Each call takes a fresh token (they are single-use).
 */

/** The subset of Cloudflare's `window.turnstile` used here. */
interface TurnstileApi {
  render(container: HTMLElement, params: Record<string, unknown>): string | undefined;
  remove(widgetId: string): void;
}

const SCRIPT_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
/** Milliseconds to wait for a token: a person may have to click. */
const TIMEOUT_MS = 60_000;
let loading: Promise<TurnstileApi> | undefined;

function loadTurnstile(): Promise<TurnstileApi> {
  const existing = (window as { turnstile?: TurnstileApi }).turnstile;
  if (existing) return Promise.resolve(existing);
  loading ??= new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      const api = (window as { turnstile?: TurnstileApi }).turnstile;
      if (api) resolve(api);
      else reject(new Error("Turnstile's script loaded without window.turnstile."));
    };
    script.onerror = () => {
      loading = undefined; // a later session may try again
      reject(new Error("Couldn't load Turnstile (blocked, offline, or a Content-Security-Policy without challenges.cloudflare.com)."));
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * Solves a Turnstile challenge for the site key the server's manifest carries (`{ siteKey }`) and resolves to the
 * token. Rejects when the script can't load, the widget errors, or no token comes in time.
 */
export async function turnstileChallenge({ siteKey }: Readonly<Record<string, unknown>>): Promise<string> {
  const turnstile = await loadTurnstile();
  // bottom-centre, above the page; library UI (data-web-agents-ui), so a click on it never makes the agent cursor yield
  const host = document.createElement("div");
  host.setAttribute("data-web-agents-ui", "turnstile");
  host.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647";
  document.body.append(host);
  let widget: string | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("Turnstile gave no token in time.")), TIMEOUT_MS);
      const fail = (what: string) => () => {
        clearTimeout(timer);
        reject(new Error(`Turnstile: ${what}.`));
      };
      widget = turnstile.render(host, {
        sitekey: String(siteKey),
        action: "web_agents_chat",
        appearance: "interaction-only",
        callback: (token: string) => {
          clearTimeout(timer);
          resolve(token);
        },
        "error-callback": fail("the challenge failed"),
        "expired-callback": fail("the token expired"),
        "timeout-callback": fail("the challenge timed out"),
      });
    });
  } finally {
    if (widget) turnstile.remove(widget);
    host.remove();
  }
}
