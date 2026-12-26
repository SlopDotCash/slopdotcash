import { expect, test } from "bun:test";
import { solanaSeed } from "./shared";

test("a Solana seed in upper-case hex decodes to the same bytes", () => {
  process.env.S373_SOLANA_SEED = "AB".repeat(32);
  expect([...solanaSeed("S373_SOLANA_SEED")]).toEqual(Array(32).fill(0xab));
  process.env.S373_SOLANA_SEED = "aB".repeat(32);
  expect([...solanaSeed("S373_SOLANA_SEED")]).toEqual(Array(32).fill(0xab));
  process.env.S373_SOLANA_SEED = "zz".repeat(32);
  expect(() => solanaSeed("S373_SOLANA_SEED")).toThrow("64-character hex seed");
});
