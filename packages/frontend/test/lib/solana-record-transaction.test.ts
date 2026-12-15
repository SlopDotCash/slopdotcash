// spec/frontend/solanaBountyPrompt.md, "The wallet sends only a saved, unexpired plan"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { SolanaRecord } from "../../src/wallets/bounty/records.schema.ts";

const decode = Schema.decodeUnknownResult(SolanaRecord);
const record = (transaction: unknown) => ({ transaction, signature: null });

it("reads a saved Solana record carrying a base64 transaction", () => {
  expect(Result.isSuccess(decode(record("AQIDBA==")))).toBe(true);
  expect(Result.isSuccess(decode(record("AQID")))).toBe(true);
});

it("refuses a saved Solana record whose transaction is not base64", () => {
  for (const bad of ["", " ", "prepared transaction", " AQID", "AQID ", "not*base64", "AQID==="]) {
    expect(Result.isSuccess(decode(record(bad)))).toBe(false);
  }
});
