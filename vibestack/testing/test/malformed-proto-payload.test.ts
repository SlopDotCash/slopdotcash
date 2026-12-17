import { describe, expect, it } from "vitest";
import { generateMalformedPayloads, SeededRng } from "../plain-properties.ts";

describe("generateMalformedPayloads", () => {
  it("carries __proto__ as an own key, not as the prototype", () => {
    const payloads = generateMalformedPayloads(new SeededRng(1), { type: "x" }, 0);
    const probe = payloads.find((p) => p !== null && typeof p === "object" && "__proto__" in p) as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(probe, "__proto__")).toBe(true);
    expect(Object.keys(probe)).toContain("__proto__");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});
