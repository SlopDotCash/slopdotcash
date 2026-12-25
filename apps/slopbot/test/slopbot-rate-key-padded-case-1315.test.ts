import { describe, expect, it } from "vitest";
import { rateOf } from "../src/route/price.ts";

describe("model rate key spelling reading", () => {
  it("reads a padded or capitalised rate key as that key", () => {
    expect(rateOf("surplus/claude-opus-5.5")?.output).toBe(3000000n);
    expect(rateOf(" surplus/claude-opus-5.5 ")?.output).toBe(3000000n);
    expect(rateOf("SURPLUS/CLAUDE-OPUS-5.5")?.output).toBe(3000000n);
    expect(rateOf("Orbio/OpenAI/GPT-6.1-Terra")?.listPrice).toBe(true);
    expect(rateOf("surplus/unknown")).toBeNull();
    expect(rateOf("")).toBeNull();
  });
});
