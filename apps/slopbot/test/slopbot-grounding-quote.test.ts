// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"
import { describe, expect, it } from "vitest";
import { evidenceFound, ruleQuoted, substantive } from "../src/review/grounding.ts";

describe("grounding quotes", () => {
  it("a punctuation-only quote is not substantive, however long", () => {
    expect(substantive("!!!!!!!!")).toBe(false);
    expect(substantive("--------")).toBe(false);
    expect(substantive("must refuse")).toBe(true);
    expect(evidenceFound(["!!!!!!!!"], "!!!!!!!!")).toBe(false);
    expect(ruleQuoted({ source: "policy.md", quote: "--------" }, [{ path: "policy.md", text: "--------" }])).toBe(false);
    expect(ruleQuoted({ source: "policy.md", quote: "must refuse" }, [{ path: "policy.md", text: "it must refuse" }])).toBe(true);
  });
});
