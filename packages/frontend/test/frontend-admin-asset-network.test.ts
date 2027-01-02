import { describe, expect, it } from "vitest";
import { withAsset } from "../src/screens/admin/editor.ts";

describe("admin asset draft", () => {
  it("clears a token address when the network changes", () => {
    const current = { network: "base", kind: "token", address: "0x1111111111111111111111111111111111111111", symbol: "TOK" } as const;
    expect(withAsset(current, { network: "solana" })).toEqual({ network: "solana", kind: "token", address: "", symbol: "" });
    expect(withAsset(current, {})).toEqual(current);
    expect(withAsset(current, { network: "solana", address: "Mint1111111111111111111111111111111111111", symbol: "NEW" }).symbol).toBe("NEW");
  });
});
