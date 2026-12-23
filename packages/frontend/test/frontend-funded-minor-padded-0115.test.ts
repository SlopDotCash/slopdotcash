// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { fundedMinor } from "../src/projections/projectView.ts";
const basis = (fundingState: string) => ({ fundingState, committedMinor: 300n, monthlyCapMinor: 200n }) as never;
describe("pool recorded padded as committed", () => {
  it("still funds up to its cap", () => {
    expect(fundedMinor(basis("committed"))).toBe(200n);
    expect(fundedMinor(basis(" Committed "))).toBe(200n);
    expect(fundedMinor(basis("COMMITTED"))).toBe(200n);
    expect(fundedMinor(basis("\tcommitted\n"))).toBe(200n);
  });
  it("still funds nothing for a pledged or unknown state", () => {
    expect(fundedMinor(basis(" pledged "))).toBe(0n);
    expect(fundedMinor(basis(""))).toBe(0n);
    expect(fundedMinor({ fundingState: "committed", committedMinor: 50n, monthlyCapMinor: 200n })).toBe(50n);
  });
});
