// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { sameRunReceipt } from "../src/projections/projectView.ts";

const receipt = {
  runId: "run-1",
  projectId: "escrow-demo",
  completedAt: "2026-12-01T00:00:00.000Z",
  deviceKeyId: "device-1",
  usage: { totalTokens: 10, costMicroUsd: "5", confidence: "exact" },
  models: ["provider/model"],
};

describe("project view receipt identity", () => {
  it("the same receipt serialised with a different key order is the same receipt (spec/frontend/projections.md, \"Monthly and lifetime standings sum the same accepted-work history\")", () => {
    const reordered = {
      models: ["provider/model"],
      usage: { confidence: "exact", costMicroUsd: "5", totalTokens: 10 },
      deviceKeyId: "device-1",
      completedAt: "2026-12-01T00:00:00.000Z",
      projectId: "escrow-demo",
      runId: "run-1",
    };
    expect(sameRunReceipt(receipt as never, reordered as never)).toBe(true);
    expect(sameRunReceipt(receipt as never, receipt as never)).toBe(true);
  });

  it("a genuinely different field is still a different receipt", () => {
    expect(sameRunReceipt(receipt as never, { ...receipt, usage: { ...receipt.usage, totalTokens: 11 } } as never)).toBe(false);
    expect(sameRunReceipt(receipt as never, { ...receipt, deviceKeyId: "device-2" } as never)).toBe(false);
    expect(sameRunReceipt(receipt as never, { ...receipt, models: ["provider/other"] } as never)).toBe(false);
  });
});
