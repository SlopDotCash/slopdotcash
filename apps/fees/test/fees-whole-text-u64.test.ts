import { describe, expect, it } from "vitest";
import { wholeText } from "../src/solana/bytes.ts";

describe("whole Solana amount text", () => {
  it("reads amounts up to the u64 bound", () => {
    expect(wholeText("0")).toBe(0n);
    expect(wholeText("18446744073709551615")).toBe(18446744073709551615n);
  });

  it("names no amount past the u64 bound", () => {
    expect(wholeText("18446744073709551616")).toBeUndefined();
    expect(wholeText("99999999999999999999999999")).toBeUndefined();
  });
});
