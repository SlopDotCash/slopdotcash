import { describe, expect, it } from "vitest";
import { networkOf } from "../src/program/manifest.ts";

describe("security network-of chain spelling reading", () => {
  it("reads a padded or capitalised chain as that chain", () => {
    expect(networkOf("base")).toBe("Base");
    expect(networkOf(" BASE " as never)).toBe("Base");
    expect(networkOf("Solana" as never)).toBe("Solana");
    expect(networkOf(" ethereum " as never)).toBe("Ethereum");
    expect(networkOf("robinhood")).toBe("Robinhood");
  });
});
