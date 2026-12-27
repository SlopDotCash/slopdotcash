import { expect, test } from "bun:test";
import { localAcceptanceNetworks } from "./shared";

const forks = ["base-sepolia", "ethereum-sepolia", "robinhood-testnet"];

test("an unknown local network is refused before any proof runs", () => {
  expect(() =>
    localAcceptanceNetworks(["base-sepolia", "typo-net", "solana-localnet"], forks),
  ).toThrow("No local proof for typo-net");
});

test("the default local run covers every fork and Solana once", () => {
  expect(localAcceptanceNetworks([], forks)).toEqual([
    ...forks,
    "solana-localnet",
  ]);
  expect(
    localAcceptanceNetworks(["solana-localnet", "solana-localnet"], forks),
  ).toEqual(["solana-localnet"]);
});
