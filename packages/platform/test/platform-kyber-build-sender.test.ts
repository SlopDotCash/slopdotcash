import { describe, expect, it } from "vitest";
import { kyberswap } from "../src/testing/quotes/kyberswap.ts";
const tokenIn = "0x1111111111111111111111111111111111111111";
const tokenOut = "0x2222222222222222222222222222222222222222";
const wallet = "0x4444444444444444444444444444444444444444";
describe("kyber quote build", () => {
  it("a kyber build sender is an address", async () => {
    const fake = kyberswap();
    fake.script.route({ tokenIn, tokenOut, amountOut: 1000n, routerAddress: "0x3333333333333333333333333333333333333333" });
    const url = new URL(`https://aggregator-api.kyberswap.com/ethereum/api/v1/routes?tokenIn=${tokenIn}&tokenOut=${tokenOut}&amountIn=100`);
    const routed = await fake.answer("GET", "/ethereum/api/v1/routes", url, undefined);
    const summary = ((await routed.response.json()) as { data: { routeSummary: unknown } }).data.routeSummary;
    const build = (sender: string) => fake.answer("POST", "/ethereum/api/v1/route/build", new URL("https://aggregator-api.kyberswap.com/ethereum/api/v1/route/build"), { routeSummary: summary, sender, recipient: wallet, slippageTolerance: 25, deadline: 1794341300, source: "test" });
    expect(build("not-an-address").response.status).toBe(400);
    expect(build(wallet).response.status).toBe(200);
  });
});
