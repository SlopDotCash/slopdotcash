// spec/operations/recordPublication.md, "Every release rebuilds /data/record.json without failing the release and never drops a published receipt"
import { describe, expect, it } from "vitest";
import { aggregateDisclosure, aggregateProposal } from "../src/release/record/agg.ts";

describe("aggregateProposal and aggregateDisclosure identity fields", () => {
  it("publishes padded proposal project, cycle and status trimmed", () => {
    const proposal = aggregateProposal({ projectId: " eliza ", cycleId: " 2026-07 ", status: " approved " });
    expect(proposal).toMatchObject({ projectId: "eliza", cycleId: "2026-07", status: "approved" });
  });

  it("publishes padded disclosure project, month, status, network and asset trimmed", () => {
    const disclosure = aggregateDisclosure({
      projectId: " eliza ",
      contributionMonth: " 2026-07 ",
      status: " paid ",
      network: " base ",
      asset: " USDC ",
    });
    expect(disclosure).toMatchObject({
      projectId: "eliza",
      month: "2026-07",
      status: "paid",
      network: "base",
      asset: "USDC",
    });
  });

  it("leaves plain fields unchanged", () => {
    expect(aggregateProposal({ projectId: "slop", cycleId: "2026-08", status: "draft" })).toMatchObject({
      projectId: "slop",
      cycleId: "2026-08",
      status: "draft",
    });
    expect(
      aggregateDisclosure({ projectId: "slop", contributionMonth: "2026-08", status: "paid", network: "base", asset: "USDC" }),
    ).toMatchObject({ projectId: "slop", month: "2026-08", status: "paid", network: "base", asset: "USDC" });
  });
});
