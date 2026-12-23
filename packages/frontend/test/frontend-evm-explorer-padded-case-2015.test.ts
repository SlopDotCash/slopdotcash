// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { evmExplorerOrigin } from "../src/kernels/explorers.ts";
describe("evm explorer origin recorded padded or in capitals", () => {
  it("resolves a padded or capitalised Base or Robinhood network to its own explorer", () => {
    expect(evmExplorerOrigin(" base ")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("BASE")).toBe("https://basescan.org");
    expect(evmExplorerOrigin(" Robinhood ")).toBe("https://robinhoodchain.blockscout.com");
  });
  it("still resolves canonical networks and the existing fallback as before", () => {
    expect(evmExplorerOrigin("base")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("robinhood")).toBe("https://robinhoodchain.blockscout.com");
    expect(evmExplorerOrigin("ethereum")).toBe("https://etherscan.io");
    expect(evmExplorerOrigin("unlisted-network")).toBe("https://etherscan.io");
  });
});
