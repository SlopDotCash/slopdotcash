import { describe, expect, it } from "vitest";
import { savedSetting, transferCandidates } from "../src/screens/funding/vault/savedPlans.ts";

describe("saved vault plan amounts", () => {
  it("still reads a readable saved amount", () => {
    expect(transferCandidates({ kind: "evmCall", value: "5", data: "0x" } as never).map((candidate) => candidate.gross)).toEqual([5n, 5n, 5n, 0n]);
    expect(savedSetting({ kind: "evmSetting", cap: "7", enabled: true } as never)).toEqual({ cap: 7n, enabled: true });
  });

  it("names nothing for an unreadable saved amount instead of throwing", () => {
    expect(transferCandidates({ kind: "evmCall", value: "oops", data: "0x" } as never)).toEqual([]);
    expect(savedSetting({ kind: "evmSetting", cap: "oops", enabled: true } as never)).toBeUndefined();
    expect(savedSetting({ kind: "solanaSetting", cap: "1.5", enabled: false } as never)).toBeUndefined();
  });
});
