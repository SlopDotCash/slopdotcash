import { describe, expect, it } from "vitest";
import { pythonSemgrepRules } from "../../gen/python.ts";
describe("pythonSemgrepRules declassify fallback", () => {
  it("matches the camelCase declassify convention when no model declares one", () => {
    const out = pythonSemgrepRules([]);
    expect(out).toContain(String.raw`declassify[A-Z][A-Za-z0-9_]*`);
    expect(out).not.toContain("declassify_");
  });
  it("still emits the exact pattern when a model declares one", () => {
    const out = pythonSemgrepRules([{ ir: { funs: [{ name: "declassifyCard" }] } }] as any);
    expect(out).toContain("pattern: declassifyCard(...)");
  });
});
