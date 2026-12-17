import { expect, it } from "vitest";
import { walletRegisteredInTime } from "../../src/kernels/disposition.ts";

const wallet = (firstAuthorizedAtMs: number) => [{ chain: "base", authorized: true, firstAuthorizedAtMs }];

it("counts a wallet confirmed as the cycle closes as in time", () => {
  expect(walletRegisteredInTime(wallet(1000), "base", 1000)).toBe(true);
  expect(walletRegisteredInTime(wallet(999), "base", 1000)).toBe(true);
});
it("still refuses a wallet confirmed after the cycle closes", () => {
  expect(walletRegisteredInTime(wallet(1001), "base", 1000)).toBe(false);
  expect(walletRegisteredInTime(wallet(0), "base", 1000)).toBe(false);
});
