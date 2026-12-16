import { describe, expect, it } from "vitest";
import { fileReceipt, prove } from "../../machine.ts";

describe("prove", () => {
  it("proving the same RegExp state twice keeps a working copy", () => {
    const state = /ab+c/gi;
    state.lastIndex = 2;
    prove("spec", state, { type: "first" });
    const again = prove("spec", state, { type: "second" });
    expect(again).not.toBe(state);
    expect(again.source).toBe("ab+c");
    expect(again.flags).toBe("gi");
    expect(again.lastIndex).toBe(2);
    expect(fileReceipt("spec", "fx", again).step).toBe("second");
    const failure = new Error("boom");
    prove("spec", failure, { type: "first" });
    expect(prove("spec", failure, { type: "second" }).message).toBe("boom");
  });
});
