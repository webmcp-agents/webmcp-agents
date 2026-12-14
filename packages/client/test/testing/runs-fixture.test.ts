import { isRunLog } from "@webmcp-agents/core/testing/internal";
import { describe, expect } from "vitest";
import { test } from "../../src/testing";

describe("the runs fixture", () => {
  test("loads in Node too: an empty log until a run happens", ({ runs }) => {
    expect(runs.events).toEqual([]);
    expect(runs.runIds()).toEqual([]);
    expect(isRunLog(runs)).toBe(true);
  });
});
