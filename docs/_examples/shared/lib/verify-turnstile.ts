const VERIFY_URL =
  "https://challenges.cloudflare.com/turnstile/v0/siteverify";

// The server side of a Turnstile challenge: Cloudflare checks the
// token the page sent against your secret key. Tokens are single-use.
export async function verifyTurnstile(
  token: string,
  req: Request,
  secret: string,
): Promise<boolean> {
  const body = new FormData();
  body.set("secret", secret);
  body.set("response", token);
  const ip = req.headers.get("cf-connecting-ip");
  if (ip) body.set("remoteip", ip);
  const res = await fetch(VERIFY_URL, { method: "POST", body });
  if (!res.ok) return false;
  const answer = (await res.json()) as { success?: boolean };
  return answer.success === true;
}
