import { expect, test } from "bun:test";
import { reconcileUpgradePayments } from "./upgrade-payments";

test("a checksummed vault record is found by its lowercased log address", async () => {
  const vault = "0xAbCdEf0123456789AbCdEf0123456789AbCdEf01";
  const record = { vault, slots: [], mappings: {} };
  const { expected, payments } = await reconcileUpgradePayments(
    { factory: "0x0000000000000000000000000000000000000001" } as never,
    {
      rpc: async () => {
        throw new Error("no log scan expected for an empty range");
      },
    } as never,
    [record] as never,
    10n,
    10n,
    2000n,
  );
  // Later-payment logs are looked up as log.address.toLowerCase().
  expect(expected.get(vault.toLowerCase())?.vault).toBe(vault);
  expect(payments).toEqual([]);
});
