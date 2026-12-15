// spec/frontend/directBountyPrompt.md, "Storage keeps the other leg and never grants settlement authority"
import { Result, Schema } from "effect";
import { expect, it } from "vitest";
import { DirectTransaction } from "../../src/wallets/bounty/records.schema.ts";

const decode = Schema.decodeUnknownResult(DirectTransaction);
const transaction = {
  from: "0x5e1f0000000000000000000000000000000000aa",
  to: "0x833589fCd6eDb6E08f4c7C32D4f71b54bdA02913",
  value: "0x0",
  data: "0xa9059cbb",
  chainId: "8453",
  nonce: "7",
};

it("reads a direct transaction naming addresses, a quantity and call data", () => {
  expect(Result.isSuccess(decode(transaction))).toBe(true);
  expect(Result.isSuccess(decode({ ...transaction, value: "1000000", data: "0x" }))).toBe(true);
});

it("refuses a direct transaction with a malformed address, value or call data", () => {
  for (const bad of ["", "payer", "0x1234", ` ${transaction.from}`, `${transaction.from} `]) {
    expect(Result.isSuccess(decode({ ...transaction, from: bad }))).toBe(false);
    expect(Result.isSuccess(decode({ ...transaction, to: bad }))).toBe(false);
  }
  for (const bad of ["", "-1", "1.5", " 1", "0x"]) {
    expect(Result.isSuccess(decode({ ...transaction, value: bad }))).toBe(false);
  }
  for (const bad of ["", "a9059cbb", "0xa9059cb", "0xzz", " 0x"]) {
    expect(Result.isSuccess(decode({ ...transaction, data: bad }))).toBe(false);
  }
});
