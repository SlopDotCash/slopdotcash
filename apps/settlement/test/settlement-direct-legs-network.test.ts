// spec/settlement/directBounty.md, "Paid legs and prior intent generations remain permanent"
import { describe, expect, it } from "vitest";
import type { Journal } from "../src/direct/journal.vibe";
import { legsOf } from "../src/direct/port.vibe";

const citation = 'spec/settlement/directBounty.md, "Paid legs and prior intent generations remain permanent"';

function journal(chain: string): Journal {
  return {
    caseId: "case-1",
    network: undefined,
    preparedAt: undefined,
    original: {
      preparedAt: "2026-12-12T00:00:00.000Z",
      afterBlock: "1",
      rail: "direct",
      network: chain,
      chain,
      asset: { address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", decimals: 6, symbol: "USDC" },
      payer: { id: "payer", address: "0x1111111111111111111111111111111111111111", digest: "d" },
      recipient: { id: "recipient", address: "0x2222222222222222222222222222222222222222", digest: "d" },
      grossBase: "100",
      feeBase: "25",
      netBase: "75",
      transfers: [{ recipient: "0x2222222222222222222222222222222222222222", amountBase: "75" }],
    },
    revisions: [],
    legs: [],
    consents: [],
    paid: false,
  };
}

describe("direct payment legs network", () => {
  it(`a stored chain named like a prototype member has no legs (${citation})`, () => {
    for (const chain of ["constructor", "toString", "hasOwnProperty", "__proto__", "polygon"]) {
      expect(legsOf(journal(chain))).toEqual([]);
    }
  });

  it(`a known chain still lists its legs on its network (${citation})`, () => {
    expect(legsOf(journal("base"))).toMatchObject([{ lane: "Researcher", state: "Unsent", network: "Base", baseUnits: "75" }]);
    expect(legsOf(journal("solana"))).toMatchObject([{ network: "Solana" }]);
  });
});
