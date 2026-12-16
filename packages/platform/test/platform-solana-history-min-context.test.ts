import { describe, expect, it } from "vitest";
import { solanaHistory } from "../src/testing/quotes/solanaHistory.ts";
describe("solana history min context slot", () => {
  it("refuses a page below the minimum context slot", async () => {
    const fake = solanaHistory(undefined);
    fake.script.signatures("addr", [{ signature: "sig", slot: 10 }]);
    const call = (options: unknown) => fake.answer(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSignaturesForAddress", params: ["addr", options] }), fake.decoded({ jsonrpc: "2.0", id: 1, method: "getSignaturesForAddress", params: ["addr", options] }));
    const refused = await (await call({ minContextSlot: 11 })).response.json() as { error?: { code: number } };
    expect(refused.error?.code).toBe(-32016);
    const served = await (await call({ minContextSlot: 10 })).response.json() as { result?: Array<unknown> };
    expect(served.result).toHaveLength(1);
  });
});
