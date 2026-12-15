import { describe, expect, it } from "vitest";
import { explored } from "../../explore.ts";

describe("explored", () => {
  it("counts an action past ninety-nine minutes", () => {
    expect(explored(0, "100:00.000 click\n", "", false)).toEqual({ kind: "held", actions: 1 });
    expect(explored(0, "01:02.003 click\n", "", false)).toEqual({ kind: "held", actions: 1 });
    expect(explored(0, "no actions\n", "", false).kind).toBe("failed");
  });
});
