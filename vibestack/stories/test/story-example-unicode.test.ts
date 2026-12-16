import { describe, expect, it } from "vitest";
import { plan } from "../variants.ts";

describe("plan", () => {
  it("keeps examples whose names differ only in non-ASCII letters", () => {
    const found = {
      name: "Card", package: "pkg", file: "src/Card.tsx", line: 1, description: "",
      props: [], design: [], inherited: [],
      meta: {
        file: "src/Card.meta.ts", args: {}, states: {}, bounds: {}, open: false, decorator: false, play: [], extra: [],
        examples: { "café": {}, caf: {}, "über cool": {} },
      },
    };
    const names = plan(found as never, 12).stories.map((story) => story.export);
    expect(names).toContain("Café");
    expect(names).toContain("Caf");
    expect(names).toContain("ÜberCool");
  });
});
