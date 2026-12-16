// spec/settlement/escrow.md, "A vault starts empty with an immutable network, asset, purpose, owner and fee recipient"
import { describe, expect, it } from "vitest";
import { monthlyCapAt } from "../src/screens/funding/vault/project.schema.ts";
const project = (cycle: string) => ({ id: "p", slug: "p", reward: { kind: "monthly-pool", monthlyCapMinor: "500", cycleCaps: [{ cycleId: "2026-12", monthlyCapMinor: cycle }] } }) as never;
describe("monthly cap cycle fallback", () => {
  it("an unreadable cycle cap falls back to the monthly cap", () => {
    expect(monthlyCapAt(project("soon"), 202612 as never)).toBe(500n);
    expect(monthlyCapAt(project("-5"), 202612 as never)).toBe(500n);
  });
  it("a readable cycle cap still names the month", () => {
    expect(monthlyCapAt(project("700"), 202612 as never)).toBe(700n);
    expect(monthlyCapAt(project("700"), 202611 as never)).toBe(500n);
  });
});
