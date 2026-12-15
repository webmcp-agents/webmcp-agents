// A stand-in for
// relkit/routes (1.2)
// so the recipes type-check without installing it (tsconfig and
// knip.json map the name here). Read from its docs and published
// package on 2026-12-14.
export declare function defineRoute(config: {
  id: string;
  handler: (request: Request) => Response | Promise<Response>;
}): unknown;
