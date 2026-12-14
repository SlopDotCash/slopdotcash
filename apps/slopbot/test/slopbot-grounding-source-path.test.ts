// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"
import { describe, expect, it } from "vitest";
import { ruleQuoted, rulesFound } from "../src/review/grounding.ts";

const policy = [{ path: "spec/slopbot/closure.md", text: "Grounding is checked by the service, never taken from the model." }];
const quote = "checked by the service";

describe("ruleQuoted source path", () => {
  it("reads a rule source spelled with redundant path segments as its policy file", () => {
    for (const source of [
      "spec/slopbot/closure.md",
      "./spec/slopbot/closure.md",
      "/spec/slopbot/closure.md",
      "spec//slopbot//closure.md",
      "spec/slopbot/./closure.md",
      "spec/other/../slopbot/closure.md",
      "spec\\slopbot\\closure.md",
    ]) {
      expect(ruleQuoted({ source, quote }, policy)).toBe(true);
    }
    expect(rulesFound([{ source: "./spec/slopbot/closure.md", quote }], policy)).toBe(true);
  });

  it("still refuses another file, an escaping path, and an unquoted rule", () => {
    expect(ruleQuoted({ source: "spec/slopbot/other.md", quote }, policy)).toBe(false);
    expect(ruleQuoted({ source: "../spec/slopbot/closure.md", quote }, policy)).toBe(false);
    expect(ruleQuoted({ source: "./spec/slopbot/closure.md", quote: "not in the policy text" }, policy)).toBe(false);
  });
});
