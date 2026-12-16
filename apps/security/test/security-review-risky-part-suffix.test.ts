import { describe, expect, it } from "vitest";
import { inspectRepository } from "../src/scanner/inspect/inspection.js";
import { planReview } from "../src/scanner/review/batches.js";

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

describe("scanner review risky part suffix", () => {
  it("keeps split parts of a risky file whose name ends in a part suffix first", () => {
    const riskyPath = "src/risky.ts#part-1-of-2";
    const inspection = inspectRepository({
      files: [
        { path: "src/a-plain.ts", bytes: bytes("export const plain = 1;\n") },
        { path: riskyPath, bytes: bytes(`export const risky = "${"x".repeat(1200000)}";\n`) },
      ],
    });
    const plan = planReview({ ...inspection, riskSignals: [riskyPath] }, 100000);
    expect(plan.mode).toBe("batched");
    if (plan.mode !== "batched") throw new Error("expected batched plan");
    const firstIds = (JSON.parse(plan.batches[0]?.evidence ?? "{}") as { items: Array<{ id: string }> }).items.map((item) => item.id);
    expect(firstIds[0]).toContain(riskyPath);
    expect(firstIds).not.toContain("src/a-plain.ts");
  });
});
