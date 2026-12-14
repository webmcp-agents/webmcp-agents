// Stand-ins for the Bun and Deno globals the recipes use, so they
// type-check without either runtime's types installed. Read from
// their docs on 2026-12-14.
type ServeHandler = (req: Request) => Response | Promise<Response>;

declare const Bun: {
  serve(options: {
    port?: number;
    routes: Record<string, ServeHandler>;
    fetch?: ServeHandler;
  }): unknown;
};

declare const Deno: {
  serve(handler: ServeHandler): unknown;
};
