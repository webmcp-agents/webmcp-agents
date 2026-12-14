// Your bot check's server side: post the token to the provider's
// verify URL with your secret key, and read its answer.
export async function verifyToken(
  token: string,
  req: Request,
): Promise<boolean> {
  const body = new FormData();
  body.set("secret", process.env.CHALLENGE_SECRET_KEY ?? "");
  body.set("response", token);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0];
  if (ip) body.set("remoteip", ip.trim());
  const url = process.env.CHALLENGE_VERIFY_URL ?? "";
  const res = await fetch(url, { method: "POST", body });
  if (!res.ok) return false;
  const answer = (await res.json()) as { success?: boolean };
  return answer.success === true;
}
