import { describe, expect, it } from "vitest";
import { freshBinderName } from "../print.ts";

describe("freshBinderName", () => {
  it("does not reuse a name already in scope", () => {
    expect(freshBinderName("set_x", new Set(["set_x"]))).toBe("set_x_");
    expect(freshBinderName("set_x", new Set(["set_x", "set_x_"]))).toBe("set_x__");
    expect(freshBinderName("set_x", new Set(["other"]))).toBe("set_x");
    expect(freshBinderName("x0", new Set(["x0"]))).toBe("x0_");
  });
});
