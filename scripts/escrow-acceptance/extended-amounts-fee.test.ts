import { expect, test } from "bun:test";
import { extendedAmounts } from "./shared";

// Ordinary awards pay the 2% fee rounded up, ceil(gross / 50), like
// scenarioAmounts. The scenario figures (50/100 units) divide exactly, so
// they are unchanged; a gross that does not divide by 50 still rounds up.
test("extended award fee rounds up like the payout fee", () => {
  const amounts = extendedAmounts(0, 1n);
  expect(amounts.award(75n)).toEqual({ gross: 75n, fee: 2n, net: 73n });
  expect(amounts.award(49n)).toEqual({ gross: 49n, fee: 1n, net: 48n });
  expect(amounts.award(50n)).toEqual({ gross: 50n, fee: 1n, net: 49n });
  expect(amounts.award(100n)).toEqual({ gross: 100n, fee: 2n, net: 98n });
});
