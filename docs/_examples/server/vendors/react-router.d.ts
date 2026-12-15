// A stand-in for
// react-router (7, framework mode)
// so the recipes type-check without installing it (tsconfig and
// knip.json map the name here). Read from its docs and published
// package on 2026-12-14.
export interface LoaderFunctionArgs {
  request: Request;
  params: Record<string, string | undefined>;
}
export interface ActionFunctionArgs {
  request: Request;
  params: Record<string, string | undefined>;
}
