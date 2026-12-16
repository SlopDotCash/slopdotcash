import { describe, expect, it } from "vitest";
import { dln } from "../src/testing/quotes/dln.ts";
const giveToken = "0x1111111111111111111111111111111111111111";
const authority = "0x2222222222222222222222222222222222222222";
const takeToken = `0x${"33".repeat(32)}`;
describe("dln order build", () => {
  it("an empty receiver is not a dln order receiver", async () => {
    const fake = dln({});
    fake.script.order({ family: "evm", srcChainId: 1n, giveToken, takeChainId: 7565164n, takeToken, takeAmount: 10n, orderId: `0x${"44".repeat(32)}`, source: authority, salt: 1n, nativeFee: 5n });
    const ask = (receiver: string) => {
      const query = new URLSearchParams({ srcChainId: "1", srcChainTokenIn: giveToken, srcChainTokenInAmount: "100", dstChainId: "7565164", dstChainTokenOut: takeToken, dstChainTokenOutAmount: "auto", dstChainTokenOutRecipient: receiver, srcChainOrderAuthorityAddress: authority, dstChainOrderAuthorityAddress: `0x${"55".repeat(32)}`, srcAllowedCancelBeneficiary: `0x${"66".repeat(32)}` });
      return fake.answer("GET", "/dln/order/create-tx", new URL(`https://dln.debridge.finance/v1.0/dln/order/create-tx?${query}`));
    };
    expect((await ask("0x")).response.status).toBe(400);
    expect((await ask(`0x${"77".repeat(32)}`)).response.status).toBe(200);
  });
});
