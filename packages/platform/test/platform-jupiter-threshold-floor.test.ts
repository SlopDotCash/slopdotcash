import { describe, expect, it } from "vitest";
import { jupiter } from "../src/testing/quotes/jupiter.ts";
describe("jupiter quote threshold", () => {
  it("the other amount threshold floors at the slippage bound", async () => {
    const fake = jupiter(undefined);
    fake.script.quote({ inputMint: "in", outputMint: "out", outAmount: 101n });
    const url = new URL("https://api.jup.ag/swap/v1/quote?inputMint=in&outputMint=out&amount=10&slippageBps=5000");
    const { response } = await fake.answer("GET", "/quote", url, undefined);
    const body = await response.json() as { otherAmountThreshold: string };
    expect(body.otherAmountThreshold).toBe("50");
  });
});
