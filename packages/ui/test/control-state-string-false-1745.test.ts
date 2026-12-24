import { describe, expect, it } from "vitest";
import { controlState } from "../src/lib/control.ts";

describe("a control flag recorded as a string", () => {
  it("does not disable or busy a control recorded as false", () => {
    expect(controlState("false" as never, "false" as never)).toEqual(controlState(false, false));
    expect(controlState("false" as never, "false" as never)).not.toHaveProperty("aria-busy");
  });
  it("still refuses a really disabled control and marks a busy one", () => {
    expect(controlState(true, false)).toHaveProperty("aria-disabled", true);
    expect(controlState(false, true)).toHaveProperty("aria-busy", true);
  });
});
