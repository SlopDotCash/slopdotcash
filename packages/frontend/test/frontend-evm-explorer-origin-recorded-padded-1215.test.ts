// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { evmExplorerOrigin } from "../src/kernels/explorers.ts";
describe("explorer origin recording spelling", () => {
  it("links a padded network the same as an ordinary one", () => {
    expect(evmExplorerOrigin(" Base ")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("ROBINHOOD")).toBe("https://robinhoodchain.blockscout.com");
    expect(evmExplorerOrigin(" Ethereum ")).toBe("https://etherscan.io");
  });
  it("still links an ordinary network as before", () => {
    expect(evmExplorerOrigin("base")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("robinhood")).toBe("https://robinhoodchain.blockscout.com");
    expect(evmExplorerOrigin("ethereum")).toBe("https://etherscan.io");
    expect(evmExplorerOrigin("solana")).toBe("https://etherscan.io");
  });
});
