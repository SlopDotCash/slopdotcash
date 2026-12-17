import { describe, expect, it } from "vitest";
import { ownerCutoffMs, shownCutoffMs } from "../src/screens/cycles/stages.ts";
describe("served cutoff before period",()=>{
  it("a served cutoff before the period does not replace the calendar cutoff",()=>{
    const period=202612 as never;
    expect(shownCutoffMs({period,servedCutoffAt:"2026-11-01T00:00:00.000Z"})).toBe(ownerCutoffMs(period));
    expect(shownCutoffMs({period,servedCutoffAt:"2027-01-05T00:00:00.000Z"})).toBe(Date.parse("2027-01-05T00:00:00.000Z"));
  });
});
