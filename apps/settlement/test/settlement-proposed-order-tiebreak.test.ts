// spec/settlement/prizePots.md, "At most the 500 highest weights share the free balance"
import { describe, expect, it } from "vitest";
import { proposedOrder } from "../src/prizes/splitList.ts";

describe("proposedOrder tie-break", () => {
  it("orders equal amounts by login without depending on the runtime locale", () => {
    const ordered = proposedOrder([
      { login: "banana", amount: "5" },
      { login: "Zebra", amount: "5" },
      { login: "apple", amount: "9" },
      { login: "alice", amount: "5" },
      { login: "Alice", amount: "5" },
    ]);
    expect(ordered.map((entry) => entry.login)).toEqual(["apple", "Alice", "alice", "banana", "Zebra"]);
  });
});
