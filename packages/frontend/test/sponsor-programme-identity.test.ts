// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { sponsorProgrammeDetailValid, sponsorProgrammeListValid } from "../src/reads/sponsorProgrammes.vibe";

function programme(id: string, projectId: string) {
  return {
    id,
    sponsor: "0x0000000000000000000000000000000000000001",
    projectId,
    network: "base-mainnet",
    vault: "0x0000000000000000000000000000000000000002",
    assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    feeBps: 250,
    startPeriod: "2026-12",
    months: 3,
    rulesDigest: "a".repeat(64),
    termsDigest: "b".repeat(64),
    termsSequence: 1,
    status: "open",
    createdAt: "2026-12-01T00:00:00.000Z",
    closedAt: null,
  };
}

function detail(id: string, receiptProgrammeId: string, intentProgrammeId: string) {
  return {
    programme: programme(id, "alpha"),
    receipts: [{ programmeId: receiptProgrammeId }],
    intents: [{ programmeId: intentProgrammeId }],
  };
}

describe("sponsor programme identity", () => {
  it("refuses a filtered list naming another project", () => {
    const list = { programmes: [programme("p1", "alpha"), programme("p2", "beta")] };
    expect(sponsorProgrammeListValid(list as never, "alpha")).toBe(false);
  });

  it("accepts a filtered list naming only the asked project, and an unfiltered list", () => {
    const list = { programmes: [programme("p1", "alpha"), programme("p2", "beta")] };
    expect(sponsorProgrammeListValid({ programmes: [programme("p1", "alpha")] } as never, "alpha")).toBe(true);
    expect(sponsorProgrammeListValid(list as never)).toBe(true);
    expect(sponsorProgrammeListValid(list as never, "")).toBe(true);
  });

  it("refuses a detail naming another programme", () => {
    expect(sponsorProgrammeDetailValid(detail("p2", "p2", "p2") as never, "p1")).toBe(false);
  });

  it("refuses receipts or intents naming another programme", () => {
    expect(sponsorProgrammeDetailValid(detail("p1", "p2", "p1") as never, "p1")).toBe(false);
    expect(sponsorProgrammeDetailValid(detail("p1", "p1", "p2") as never, "p1")).toBe(false);
  });

  it("accepts a detail naming the asked programme throughout", () => {
    expect(sponsorProgrammeDetailValid(detail("p1", "p1", "p1") as never, "p1")).toBe(true);
  });
});
