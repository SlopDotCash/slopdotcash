import { describe, expect, it } from "vitest";
import { parseIrJson } from "../../gen/types.ts";

describe("parseIrJson", () => {
  it("reads an integer literal written in exponent or fractional form exactly", () => {
    expect(parseIrJson('{"kind":"int","value":1e21}').value).toBe(10n ** 21n);
    expect(parseIrJson('{"kind":"int","value":-1.5e21}').value).toBe(-15n * 10n ** 20n);
    expect(parseIrJson('{"kind":"int","value":1000000000000000000.0}').value).toBe(10n ** 18n);
    expect(parseIrJson('{"kind":"int","value":12345678901234567890}').value).toBe(12345678901234567890n);
  });

  it("leaves safe numbers and non-integers as numbers", () => {
    expect(parseIrJson('{"kind":"int","value":42}').value).toBe(42);
    expect(parseIrJson('{"kind":"int","value":1.5}').value).toBe(1.5);
    expect(parseIrJson('{"kind":"str","value":"1e21"}').value).toBe("1e21");
  });
});
