// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"; spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { evmExplorerOrigin } from "../src/kernels/explorers.ts";

describe("evmExplorerOrigin", () => {
  it("names the Base and Robinhood explorers for a capitalised or padded network", () => {
    expect(evmExplorerOrigin("BASE")).toBe("https://basescan.org");
    expect(evmExplorerOrigin(" robinhood ")).toBe("https://robinhoodchain.blockscout.com");
  });

  it("still falls back to Ethereum for an unknown network", () => {
    expect(evmExplorerOrigin("base")).toBe("https://basescan.org");
    expect(evmExplorerOrigin("ethereum")).toBe("https://etherscan.io");
    expect(evmExplorerOrigin("unknown")).toBe("https://etherscan.io");
  });
});
