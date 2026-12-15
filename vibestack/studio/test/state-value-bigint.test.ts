import { describe, expect, it } from "vitest";
import { formatStateValue } from "../src/page/componentsModel.ts";

describe("formatStateValue", () => {
  it("a bigint state value is shown, not blank", () => {
    expect(formatStateValue(9007199254740993n)).toBe("9007199254740993");
    expect(formatStateValue(9007199254740993n, true)).toBe("9007199254740993");
    expect(formatStateValue(7)).toBe("7");
    expect(formatStateValue("x")).toBe("x");
  });
});
