import { expect, test } from "bun:test";
import { hasVault } from "./upgrade-verification";

test("a checksummed vault from an older plan is found in creation history", () => {
  const inventory = ["0xabc0000000000000000000000000000000000001"];
  expect(hasVault(inventory, "0xAbC0000000000000000000000000000000000001")).toBe(true);
  expect(hasVault(inventory, "0xabc0000000000000000000000000000000000002")).toBe(false);
  expect(hasVault([], inventory[0])).toBe(false);
});
