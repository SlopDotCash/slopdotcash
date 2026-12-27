import { expect, test } from "bun:test";
import { assertNoRepeatedLocalNetwork } from "./shared";

test("a repeated local network is refused before any proof runs", () => {
  expect(() =>
    assertNoRepeatedLocalNetwork(["base-sepolia", "base-sepolia"]),
  ).toThrow("Local network base-sepolia is repeated");
  expect(() =>
    assertNoRepeatedLocalNetwork(["base-sepolia", "solana-localnet"]),
  ).not.toThrow();
});
