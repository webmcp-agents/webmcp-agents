// A stand-in for
// relkit (1.2)
// so the recipes type-check without installing it (tsconfig and
// knip.json map the name here). Read from its docs and published
// package on 2026-12-14. In an app, `relkit check` generates the
// typed handle; here every function takes and answers any value.
// biome-ignore lint/suspicious/noExplicitAny: an untyped stand-in
type Fn = (input: any) => Promise<any>;
export declare function getRelkit(): {
  functions: Record<string, Record<string, Fn>>;
};
