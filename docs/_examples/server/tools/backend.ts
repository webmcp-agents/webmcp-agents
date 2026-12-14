// Stands in for your app's own code: the docs never show this file.
// The server tools call it as they would call your services.

interface User {
  id: string;
}

/** The signed-in user from the request's cookies; throws if none. */
export async function requireUser(request: Request): Promise<User> {
  const cookie = request.headers.get("cookie") ?? "";
  const id = /(?:^|; )uid=([^;]+)/.exec(cookie)?.[1];
  if (!id) {
    throw Object.assign(new Error("Sign in first."), {
      code: "unauthorized",
    });
  }
  return { id };
}

export const refunds = {
  async create(user: User, orderId: string) {
    return { id: `rf_${user.id}_${orderId}`, orderId };
  },
};

export const inventory = {
  async count(slug: string) {
    return slug.length;
  },
};
