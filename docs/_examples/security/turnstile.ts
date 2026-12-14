// The page's side of the agent server's Turnstile challenge:
// <WebAgentsProvider challenge={turnstileChallenge}>. The provider
// calls it only when the server asks, with the manifest's site key.

interface Turnstile {
  render(host: HTMLElement, params: object): string | undefined;
  remove(widget: string): void;
}

const SCRIPT =
  "https://challenges.cloudflare.com/turnstile/v0/api.js" +
  "?render=explicit";
let loading: Promise<Turnstile> | undefined;

// Cloudflare's script, injected on first use (never bundled).
function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => {
      const api = (window as { turnstile?: Turnstile }).turnstile;
      if (api) resolve(api);
      else reject(new Error("Turnstile did not load."));
    };
    script.onerror = () => {
      loading = undefined;
      reject(new Error("Couldn't load Turnstile."));
    };
    document.head.append(script);
  });
  return loading;
}

// Resolves to a fresh token: tokens are single-use.
export async function turnstileChallenge({
  siteKey,
}: Readonly<Record<string, unknown>>): Promise<string> {
  const turnstile = await loadTurnstile();
  // Library UI: a click on the widget never makes the cursor yield.
  const host = document.createElement("div");
  host.setAttribute("data-web-agents-ui", "turnstile");
  document.body.append(host);
  let widget: string | undefined;
  try {
    return await new Promise<string>((resolve, reject) => {
      widget = turnstile.render(host, {
        sitekey: String(siteKey),
        action: "web_agents_chat",
        appearance: "interaction-only",
        callback: resolve,
        "error-callback": () => reject(new Error("Turnstile failed.")),
        "expired-callback": () => reject(new Error("Token expired.")),
      });
    });
  } finally {
    if (widget) turnstile.remove(widget);
    host.remove();
  }
}
