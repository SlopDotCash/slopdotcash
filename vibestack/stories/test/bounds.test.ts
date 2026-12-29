import { expect, it } from "vitest";
import type { Found } from "../analyze.ts";
import { plan } from "../variants.ts";

const meter = (bounds: Record<string, unknown>): Found => ({
  name: "Meter",
  file: "src/Meter.tsx",
  line: 1,
  description: "",
  package: "@fixture/kit",
  props: [{ name: "value", kind: "number", required: true }],
  design: [],
  inherited: [],
  meta: { file: "src/Meter.meta.ts", args: {}, examples: {}, states: {}, bounds, open: false, decorator: false, play: [], extra: [] },
});

it("reports bounds whose least is greater than their greatest, instead of swapping the min and max stories", () => {
  const planned = plan(meter({ value: [100, 0] }), 12);
  expect(planned.diagnostics).toEqual([
    'Meter: `bounds` of "value" must be written out as two finite numbers, `[least, greatest]` with least no greater than greatest, in Meter.meta.ts',
  ]);
  expect(planned.catalog.map((s) => s.name)).toEqual(["Default"]);
});

it("reports a bound that is not finite, whose max story would render as null", () => {
  const planned = plan(meter({ value: [0, Infinity] }), 12);
  expect(planned.diagnostics).toHaveLength(1);
  expect(planned.catalog.map((s) => s.name)).toEqual(["Default"]);
});

it("keeps ordered finite bounds as the min and max stories", () => {
  const planned = plan(meter({ value: [0, 100] }), 12);
  expect(planned.diagnostics).toEqual([]);
  expect(planned.catalog.map((s) => [s.name, s.args])).toEqual([
    ["Default", { value: 0 }],
    ["Value Min", { value: 0 }],
    ["Value Max", { value: 100 }],
  ]);
});
