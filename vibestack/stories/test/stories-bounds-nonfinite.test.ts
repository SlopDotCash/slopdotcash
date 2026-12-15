import { describe, expect, it } from "vitest";
import { plan } from "../variants.ts";

const found = (bounds: Record<string, unknown>) => ({
  package: "@repo/ui", name: "Meter", part: false, inherited: [], unlinked: undefined, manual: undefined, model: undefined,
  props: [{ name: "level", kind: "number", required: true }],
  meta: { file: "Meter.meta.ts", args: {}, bounds },
}) as never;

describe("plan bounds", () => {
  it("a non-finite or reversed bound is a diagnostic, not a story argument", () => {
    for (const bound of [[Number.NaN, 5], [0, Number.POSITIVE_INFINITY], [5, 1]]) {
      const planned = plan(found({ level: bound }), 10);
      expect(planned.diagnostics.join("\n")).toContain("bounds");
      expect(planned.stories.map((s) => s.export)).not.toContain("LevelMin");
      expect(planned.stories.map((s) => s.args).join(" ")).not.toContain("null");
    }
    const ok = plan(found({ level: [1, 5] }), 10);
    expect(ok.diagnostics).toEqual([]);
    expect(ok.stories.map((s) => s.export)).toContain("LevelMin");
    expect(ok.stories.map((s) => s.export)).toContain("LevelMax");
  });
});
