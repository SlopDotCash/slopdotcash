import { describe, expect, it } from "vitest";
import { plan } from "../variants.ts";

const component = {
  name: "Meter",
  file: "Meter.tsx",
  line: 1,
  description: "",
  package: "pkg",
  props: [{ name: "count", kind: "number", required: true }],
  meta: {
    file: "Meter.meta.ts",
    args: {},
    examples: {},
    states: {},
    bounds: { count: [-Infinity, Infinity] },
    open: false,
    decorator: false,
    play: [],
    extra: [],
  },
  design: [],
  inherited: [],
} as never;

describe("plan numeric bounds", () => {
  it("writes an infinite bound as the number it is", () => {
    const planned = plan(component, 12);
    expect(planned.stories.find((story) => story.export === "CountMin")?.args).toContain("count: -Infinity");
    expect(planned.stories.find((story) => story.export === "CountMax")?.args).toContain("count: Infinity");
    expect(planned.catalog.find((story) => story.name === "Count Max")?.args.count).toBe(Infinity);
  });
});
