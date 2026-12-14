// A stand-in for
// hono (4)
// so the recipes type-check without installing it (tsconfig and
// knip.json map the name here). Read from its docs and published
// package on 2026-12-14.
interface Context {
  req: { raw: Request };
}
type Handler = (c: Context) => Response | Promise<Response>;
export declare class Hono {
  all(path: string, handler: Handler): this;
  fetch: (req: Request) => Response | Promise<Response>;
}
