// spec/frontend/vaultLocks.md, "Story: Review a month lock before the wallet is asked"
import { describe, expect, it } from "vitest";
import { contractError, lockRefusal } from "../src/wallets/owner/pledgeRefusals.ts";

describe("a lock refusal carried as an error name", () => {
  it("recognises the contract error named by the error itself", () => {
    expect(lockRefusal({ name: "PledgeTooLow" })).toContain("already locked at a higher amount");
    expect(lockRefusal({ cause: { name: "PledgeTooLow()" } })).toContain("already locked at a higher amount");
  });

  it("recognises the contract error named inside revert data", () => {
    expect(lockRefusal({ data: { errorName: "InvalidInput" } })).toContain("months changed");
    expect(contractError({ errorName: "InvalidInput" }, { name: "InvalidInput", selector: "0x1234abcd" })).toBe(true);
  });

  it("refuses no lock for a wallet error whose name only contains a contract error's name", () => {
    expect(lockRefusal({ name: "SomethingElse" })).toBeUndefined();
    expect(lockRefusal({ name: "InvalidInputRpcError", code: -32000, message: "Missing or invalid parameters." })).toBeUndefined();
    expect(lockRefusal({ error: { name: "InvalidInputRpcError", code: -32000 } })).toBeUndefined();
  });
});
