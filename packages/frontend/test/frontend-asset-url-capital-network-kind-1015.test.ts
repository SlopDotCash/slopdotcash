import { describe, expect, it } from "vitest";
import { assetUrl, evmExplorerOrigin } from "../src/kernels/explorers.ts";

describe("an asset network or kind written in capitals", () => {
  it("still links to its explorer", () => {
    expect(assetUrl({ kind: "Native", network: "Solana", address: "So111" } as never)).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "token", network: "Base", address: "0xabc" } as never)).toBe("https://basescan.org/token/0xabc");
    expect(assetUrl({ kind: "Native", network: "Robinhood", address: "0xabc" } as never)).toBe("https://robinhoodchain.blockscout.com/");
    expect(evmExplorerOrigin("Base")).toBe("https://basescan.org");
    expect(assetUrl({ kind: "native", network: "solana", address: "So111" })).toBe("https://solscan.io/");
    expect(assetUrl({ kind: "token", network: "base", address: "0xabc" })).toBe("https://basescan.org/token/0xabc");
    expect(assetUrl({ kind: "token", network: "ethereum", address: "0xabc" })).toBe("https://etherscan.io/token/0xabc");
  });
});
