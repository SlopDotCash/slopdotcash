import { describe, expect, it } from "vitest";
import { awardMonths, backlogExempt, slopbotSettings } from "../src/screens/projects/summary.ts";

const project = (kind: string, rewardMode: string, monthlyCapMinor: bigint) =>
  ({ reward: { kind, cycleCaps: [], monthlyCapMinor }, securityBounty: { rewardMode } }) as never;
const nowMs = Date.parse("2026-12-24T00:00:00.000Z");

describe("a project summary recorded in another spelling", () => {
  it("still reads its backlog exemption", () => {
    expect(backlogExempt(project("monthly_pool", "separate", 100n), nowMs)).toBe(false);
    expect(backlogExempt(project("monthly_pool", "bounty_only", 100n), nowMs)).toBe(true);
    expect(backlogExempt(project("external_prize_share", "separate", 100n), nowMs)).toBe(true);
    expect(backlogExempt(project("monthly-pool", "separate", 0n), nowMs)).toBe(true);
  });
  it("still lists its award months and active setting", () => {
    const cycles = [
      { projectId: "engine", kind: "monthly_pool", contributors: [{}], cycleId: "2026-11" },
      { projectId: "engine", kind: "external_prize_share", contributors: [{}], cycleId: "2026-12" },
    ] as never;
    expect(awardMonths(cycles, "engine")).toEqual(["2026-11"]);
    expect(slopbotSettings({ status: "Active", record: {} } as never).active).toBe(true);
    expect(slopbotSettings({ status: "Paused", record: {} } as never).active).toBe(false);
  });
});
