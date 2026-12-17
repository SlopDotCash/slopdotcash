import { describe, expect, it } from "vitest";
import { readHistory } from "../src/wallets/bounty/records.ts";
describe("proto history entry", () => {
  it("a history entry named __proto__ is kept as an entry", () => {
    const kept = readHistory(JSON.stringify({ ["__proto__"]: { message: "m", signature: "s" }, a: { message: "m2", signature: "s2" } }));
    expect(Object.keys(kept).sort()).toEqual(["__proto__", "a"]);
    expect(kept["__proto__"]).toEqual({ message: "m", signature: "s" });
  });
});
