import { describe, expect, it } from "vitest";
import { humanCheckResolverKey } from "../src/signer/humanCheckResolverKey.ts";
const intent={depositId:`0x${"1".repeat(64)}`,refund:true,chainId:8453,contract:`0x${"2".repeat(40)}`};
describe("resolver sign fields",()=>{
  it("a resolver transaction with impossible fields is not signed",async()=>{
    const key=humanCheckResolverKey(`0x${"0".repeat(63)}1`);
    expect(key).toBeDefined();
    await expect(key?.sign({intent,nonce:-1,gas:21000n,maxFeePerGas:1n,maxPriorityFeePerGas:1n} as never)).resolves.toBeUndefined();
    await expect(key?.sign({intent,nonce:0,gas:21000n,maxFeePerGas:1n,maxPriorityFeePerGas:1n} as never)).resolves.toMatch(/^0x/);
  });
});
