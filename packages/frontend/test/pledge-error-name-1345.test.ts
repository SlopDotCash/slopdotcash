import { describe, expect, it } from "vitest";
import { lockRefusal } from "../src/wallets/owner/pledgeRefusals.ts";

describe("lockRefusal", () => {
  it("recognises a refusal carried only in the error name", () => {
    expect(lockRefusal({ name: "PledgeTooLow" })).toContain("already locked");
  });
  it("still recognises a message and ignores an unrelated name", () => {
    expect(lockRefusal({ message: "PledgeTooLow" })).toContain("already locked");
    expect(lockRefusal({ name: "SomethingElse" })).toBeUndefined();
  });
});
