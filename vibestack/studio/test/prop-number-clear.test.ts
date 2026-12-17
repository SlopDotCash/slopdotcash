import { describe, expect, it } from "vitest";
import { parseNumberArg } from "../src/page/Components.tsx";

describe("parseNumberArg", () => {
  it("leaves empty and incomplete input unset", () => {
    expect(parseNumberArg("")).toBeUndefined();
    expect(parseNumberArg("-")).toBeUndefined();
    expect(parseNumberArg("1e999")).toBeUndefined();
  });
  it("parses finished numbers, including zero", () => {
    expect(parseNumberArg("0")).toBe(0);
    expect(parseNumberArg("-2.5")).toBe(-2.5);
    expect(parseNumberArg("42")).toBe(42);
  });
});
