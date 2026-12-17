// spec/frontend/monthLock.md, "A failed transaction locks or releases nothing, an included lock waits for the finalized read before the card shows it, and an included release lowers the shown total at once"
import { describe, expect, it } from "vitest";
import { contractError, lockRefusal } from "../src/wallets/owner/pledgeRefusals.ts";

describe("a lock refusal carried as an error name", () => {
  it("recognises the contract error named by the error itself", () => {
    expect(lockRefusal({ name: "PledgeTooLow" })).toContain("already locked at a higher amount");
  });

  it("recognises the contract error named inside revert data", () => {
    expect(lockRefusal({ data: { errorName: "InvalidInput" } })).toContain("months changed");
    expect(contractError({ errorName: "InvalidInput" }, { name: "InvalidInput", selector: "0x1234abcd" })).toBe(true);
  });

  it("still refuses no lock for an unrelated error name", () => {
    expect(lockRefusal({ name: "SomethingElse" })).toBeUndefined();
  });
});
