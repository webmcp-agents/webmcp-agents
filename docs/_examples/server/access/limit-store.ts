import type { LimitStore } from "@webmcp-agents/chat/server";

const url = process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.UPSTASH_REDIS_REST_TOKEN;

// Counts in Redis (Upstash's REST API), so every instance shares
// them: one counter per key and window, gone when the window ends.
export const store: LimitStore = {
  async hit(key, limit, windowMs) {
    const slot = `${key}:${Math.floor(Date.now() / windowMs)}`;
    const res = await fetch(`${url}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify([
        ["INCR", slot],
        ["PEXPIRE", slot, String(windowMs)],
      ]),
    });
    const [count] = (await res.json()) as [{ result: number }];
    return { ok: count.result <= limit };
  },
};
