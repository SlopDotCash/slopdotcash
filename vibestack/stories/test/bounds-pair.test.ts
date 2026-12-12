import { expect, it } from "vitest";
import type { Found } from "../analyze.ts";
import { plan } from "../variants.ts";

const meter = (bounds: Record<string, unknown>): Found => ({
  name: "Meter",
  file: "Meter.tsx",
  line: 1,
  description: "",
  package: "kit",
  props: [{ name: "value", kind: "number", required: true }],
  meta: { file: "Meter.meta.ts", args: {}, examples: {}, states: {}, bounds, open: false, decorator: false, play: [], extra: [] },
  design: [],
  inherited: [],
});

it("reports a bound that is not a least-to-greatest pair of finite numbers instead of generating its stories", () => {
  for (const bounds of [{ value: [5, 1] }, { value: [0, Number.POSITIVE_INFINITY] }, { value: [Number.NaN, 10] }]) {
    const planned = plan(meter(bounds), 20);
    expect(planned.diagnostics).toEqual(['Meter: `bounds` of "value" must be written out as two numbers, `[least, greatest]`, in Meter.meta.ts']);
    expect(planned.stories.map((story) => story.export)).toEqual(["Default"]);
    expect(planned.catalog.map((story) => story.args)).toEqual([{ value: 0 }]);
  }
  const planned = plan(meter({ value: [0, 100] }), 20);
  expect(planned.diagnostics).toEqual([]);
  expect(planned.stories.map((story) => story.export)).toEqual(["Default", "ValueMin", "ValueMax"]);
});
