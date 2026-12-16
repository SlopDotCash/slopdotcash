import { describe, expect, it } from "vitest";
import { censusParts } from "../src/corrections/collect/months.ts";
describe("census range", () => {
  it("an impossible census range splits into no parts", () => {
    expect(censusParts(-86400000, 0)).toEqual([]);
    expect(censusParts(Number.NaN, 86400000)).toEqual([]);
    expect(censusParts(0, Number.POSITIVE_INFINITY)).toEqual([]);
    expect(censusParts(86400000, 86400000)).toEqual([]);
  });
  it("a forward range still splits by month", () => {
    expect(censusParts(0, 86400000)).toEqual([{ from: 0, to: 86400000 }]);
  });
});
