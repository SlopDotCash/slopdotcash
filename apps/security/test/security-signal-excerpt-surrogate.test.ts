import { describe, expect, it } from "vitest";
import { signalExcerpt } from "../src/scanner/inspect/rules.ts";
describe("signal excerpt surrogate", () => {
  it("an excerpt window does not split a surrogate pair", () => {
    const text = "\u{1F600}" + "a".repeat(1535) + "eval(";
    const excerpt = signalExcerpt("a.js", text) ?? "";
    expect(excerpt).toContain("\u{1F600}");
    expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(excerpt)).toBe(false);
    expect(signalExcerpt("a.js", "eval(x)")).toContain("eval(");
  });
});
