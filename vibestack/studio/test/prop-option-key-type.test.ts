import { describe, expect, it } from "vitest";
import { propOptionKey } from "../src/page/Components.tsx";

describe("propOptionKey", () => {
  it("tells options that stringify alike apart", () => {
    expect(propOptionKey(1)).not.toBe(propOptionKey("1"));
    expect(propOptionKey(true)).not.toBe(propOptionKey("true"));
  });
  it("is stable for the same option", () => {
    expect(propOptionKey("sm")).toBe(propOptionKey("sm"));
  });
});
