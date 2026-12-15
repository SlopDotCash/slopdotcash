import { describe, expect, it } from "vitest";
import { parseIrJson } from "../../gen/types.ts";

describe("parseIrJson", () => {
  it("keeps every digit of an integer spelled with an exponent or fraction", () => {
    expect(parseIrJson('{"kind":"int","value":12345678901234567890e0}').value).toBe(12345678901234567890n);
    expect(parseIrJson('{"kind":"int","value":1.2345678901234567890e19}').value).toBe(12345678901234567890n);
    expect(parseIrJson('{"kind":"int","value":42}').value).toBe(42);
    expect(parseIrJson('{"kind":"int","value":12345678901234567890}').value).toBe(12345678901234567890n);
  });
});
