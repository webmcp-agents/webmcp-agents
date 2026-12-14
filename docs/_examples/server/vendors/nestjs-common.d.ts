// A stand-in for
// @nestjs/common (11)
// so the recipes type-check without installing it (tsconfig and
// knip.json map the name here). Read from its docs and published
// package on 2026-12-14.
type Class = abstract new (...args: never[]) => unknown;
export declare function Module(metadata: {
  imports?: unknown[];
  controllers?: unknown[];
  providers?: unknown[];
}): (target: Class, context?: unknown) => void;
