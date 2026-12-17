import { describe, expect, it } from "vitest";
import { isJsonContentType } from "../deploy/lib.ts";

describe("isJsonContentType", () => {
  it("accepts whitespace before the parameter separator", () => {
    expect(isJsonContentType("application/json ; charset=utf-8")).toBe(true);
    expect(isJsonContentType("application/json; charset=utf-8")).toBe(true);
    expect(isJsonContentType("Application/JSON")).toBe(true);
  });
  it("still rejects lookalike media types", () => {
    expect(isJsonContentType("application/jsonx")).toBe(false);
    expect(isJsonContentType("text/json")).toBe(false);
    expect(isJsonContentType(null)).toBe(false);
  });
});
