// spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model"
import { describe, expect, it } from "vitest";
import { evidenceFound, ruleQuoted, substantive } from "../src/review/grounding.ts";

describe("slopbot grounding quotes", () => {
  it('a quote of invisible characters is not substantive evidence (spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model")', () => {
    const zwsp = "\u200b".repeat(8);
    const wordJoiner = "\u2060".repeat(8);
    const tags = "\u{E0020}".repeat(4);
    const brailleBlank = "\u2800".repeat(8);
    expect(substantive(zwsp)).toBe(false);
    expect(substantive(wordJoiner)).toBe(false);
    expect(substantive(tags)).toBe(false);
    expect(substantive(brailleBlank)).toBe(false);
    expect(evidenceFound([zwsp], `title ${zwsp} body`)).toBe(false);
    expect(ruleQuoted({ source: "CONTRIBUTING.md", quote: zwsp }, [{ path: "CONTRIBUTING.md", text: `rules ${zwsp}` }])).toBe(false);
  });

  it('a visible quote still grounds, joiners inside it aside (spec/slopbot/closure.md, "Grounding and the duplicate relation are checked by the service, never taken from the model")', () => {
    expect(substantive("the fix is in")).toBe(true);
    expect(evidenceFound(["the fix is in"], "body: the fix is in, verified")).toBe(true);
    expect(ruleQuoted({ source: "CONTRIBUTING.md", quote: "run the tests" }, [{ path: "CONTRIBUTING.md", text: "please run the tests first" }])).toBe(true);
  });
});
