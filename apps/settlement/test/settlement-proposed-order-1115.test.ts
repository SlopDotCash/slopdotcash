// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { proposedOrder } from "../src/prizes/splitList.ts";

describe("proposed split order", () => {
  it("keeps readable amounts descending and puts unreadable amounts last", () => {
    const ordered = proposedOrder([
      { login: "aaa", amount: "not-a-number" },
      { login: "zzz", amount: "0" },
      { login: "mid", amount: "10" },
      { login: "bbb", amount: "-5" },
      { login: "top", amount: "25" },
    ]);
    expect(ordered.map((entry) => entry.login)).toEqual(["top", "mid", "zzz", "aaa", "bbb"]);
  });
});
