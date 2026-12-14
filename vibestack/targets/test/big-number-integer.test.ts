import { describe, expect, it } from "vitest";
import { bigNumberInteger } from "../../gen/types.ts";

const traceInt = (coefficient: string[], exponent: string, sign = "1") => ({
  c: coefficient.map((g) => ({ "#bigint": g })),
  e: { "#bigint": exponent },
  s: { "#bigint": sign },
});

describe("bigNumberInteger", () => {
  it("decodes ordinary trace integers exactly", () => {
    expect(bigNumberInteger(traceInt(["1"], "20"))).toBe(10n ** 20n);
    expect(bigNumberInteger(traceInt(["123", "456"], "16", "-1"))).toBe(-12300000000000456n);
  });

  it("refuses an exponent or coefficient beyond 100k digits instead of materialising it", () => {
    expect(bigNumberInteger(traceInt(["1"], "1000000"))).toBeUndefined();
    expect(bigNumberInteger(traceInt(Array.from({ length: 10_001 }, () => "1"), "140000"))).toBeUndefined();
  });
});
