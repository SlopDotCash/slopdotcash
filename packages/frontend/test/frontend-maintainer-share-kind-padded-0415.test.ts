// spec/frontend/views.md, "A published maintainer share shows this month's share, and next month's while a change waits"
import { describe, expect, it } from "vitest";
import { maintainerShareLines } from "../src/projections/maintainerShare.ts";
const now = new Date("2026-12-15T00:00:00Z");
const project = (kind: string) => ({ reward: { kind, monthlyCapMinor: "250000000", maintainerShare: 2000 } }) as never;
const deciders = "split among the maintainers who merge or close outside pull requests";
describe("maintainer share pool kind recorded padded", () => {
  it("still shows this month's share", () => {
    const lines = { notice: `Maintainer share: 20% of the monthly amount, ${deciders}.`, card: "Maintainer share 20%" };
    expect(maintainerShareLines(project(" Monthly-Pool "), now)).toEqual(lines);
    expect(maintainerShareLines(project("\tMONTHLY-POOL\n"), now)).toEqual(lines);
    expect(maintainerShareLines(project("monthly-pool"), now)).toEqual(lines);
  });
  it("still shows no share for another reward kind", () => {
    expect(maintainerShareLines(project(" one-off "), now)).toBeNull();
    expect(maintainerShareLines(project("monthly-pools"), now)).toBeNull();
    expect(maintainerShareLines(project(""), now)).toBeNull();
  });
});
