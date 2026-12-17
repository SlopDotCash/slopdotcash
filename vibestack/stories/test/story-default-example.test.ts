import { describe, expect, it } from "vitest";
import { plan } from "../variants.ts";

const found = (meta: Record<string, unknown>) => ({
  name: "Card", package: "pkg", file: "src/Card.tsx", line: 1, description: "",
  props: [], design: [], inherited: [],
  meta: { file: "src/Card.meta.ts", args: {}, examples: {}, states: {}, bounds: {}, open: false, decorator: false, play: [], extra: [], ...meta },
});

describe("plan", () => {
  it("diagnoses an example named Default instead of dropping it silently", () => {
    const result = plan(found({ examples: { Default: {}, Other: {} } }) as never, 12);
    expect(result.diagnostics.join("\n")).toMatch(/Default/);
    expect(result.stories.map((s) => s.export)).toContain("Other");
  });
  it("diagnoses a state named default and stays quiet otherwise", () => {
    expect(plan(found({ states: { default: {} } }) as never, 12).diagnostics.join("\n")).toMatch(/Default/);
    expect(plan(found({ examples: { Other: {} } }) as never, 12).diagnostics).toEqual([]);
  });
});
