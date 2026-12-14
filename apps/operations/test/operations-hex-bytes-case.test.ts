// spec/operations/escrowQualification.md, "Each new attempt passes current checks, fits the remaining budget, and binds the exact scoped operation"
import { describe, expect, it } from "vitest";
import { bytesHex, hexBytes } from "../src/qualification/escrow/envelope.ts";

describe("operations escrow envelope hex", () => {
  it("hex bytes spelled in another case still decode", () => {
    expect(hexBytes("0xdeadbeef")).toEqual(Uint8Array.of(0xde, 0xad, 0xbe, 0xef));
    expect(hexBytes("0xDEADBEEF")).toEqual(Uint8Array.of(0xde, 0xad, 0xbe, 0xef));
    expect(hexBytes("0xDeAdBeEf")).toEqual(Uint8Array.of(0xde, 0xad, 0xbe, 0xef));
    expect(hexBytes("0XDEADBEEF")).toEqual(Uint8Array.of(0xde, 0xad, 0xbe, 0xef));
    expect(hexBytes("0Xdeadbeef")).toEqual(Uint8Array.of(0xde, 0xad, 0xbe, 0xef));
    expect(bytesHex(hexBytes("0xDEAD") ?? new Uint8Array())).toBe("0xdead");
    expect(bytesHex(hexBytes("0XDEAD") ?? new Uint8Array())).toBe("0xdead");
    expect(hexBytes("0xabc")).toBeUndefined();
    expect(hexBytes("0Xabc")).toBeUndefined();
    expect(hexBytes("0X")).toBeUndefined();
    expect(hexBytes("dead")).toBeUndefined();
  });
});
