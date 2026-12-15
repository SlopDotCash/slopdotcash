// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { jsonText } from "../src/solana/bytes.ts";

describe("jsonText", () => {
  it("reads a value JSON cannot encode as null instead of throwing", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(jsonText(1n)).toBe("null");
    expect(jsonText(circular)).toBe("null");
    expect(jsonText({ amount: 1n })).toBe("null");
  });

  it("keeps ordinary JSON encoding", () => {
    expect(jsonText({ a: 1 })).toBe('{"a":1}');
    expect(jsonText("x")).toBe('"x"');
    expect(jsonText(undefined)).toBe("null");
  });
});
