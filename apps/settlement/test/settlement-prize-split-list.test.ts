// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { evmAddress } from "../src/chain/evm/abi.ts";
import { rankedWeights, splitList } from "../src/prizes/splitList.ts";

const citation = 'spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"';

const weights = [
  { githubId: "12345", login: "erin", points: 50 },
  { githubId: "9007199254740991", login: "dave", points: 40 },
  { githubId: "9007199254740993", login: "alice", points: 30 },
  { githubId: "9007199254740992", login: "bob", points: 20 },
  { githubId: "99999999999999999999", login: "carol", points: 10 },
];

describe("prize split actor ids", () => {
  it(`ranks only github ids that survive the Number actor conversion exactly (${citation})`, () => {
    expect(rankedWeights(weights, new Set()).map((weight) => weight.githubId)).toEqual(["12345", "9007199254740991"]);
  });

  it(`keeps each ranked entry's own actor id and login in the split list (${citation})`, () => {
    const vault = evmAddress("0x1111111111111111111111111111111111111111");
    if (vault === undefined) throw new Error("test vault address must parse");
    const list = splitList(vault, 1000n, weights, new Set());
    expect(list).toBeDefined();
    const entries = [...(list?.entries ?? [])].sort((left, right) => (BigInt(left.actorId) < BigInt(right.actorId) ? -1 : 1));
    expect(entries.map((entry) => [entry.actorId, entry.login])).toEqual([
      ["12345", "erin"],
      ["9007199254740991", "dave"],
    ]);
    expect(list?.total).toBe(1000n);
  });
});
