// spec/frontend/readyLabelForm.md, "The control starts off with the defaults when nothing is saved, saves only bounded settings while on, and keeps the owner's numbers when turned off"; spec/backend/readyLabelSettings.md, "Ready-label settings are bounded, off when absent or disabled, and only add protected paths"
import { describe, expect, it } from "vitest";
import { readySummary } from "../src/screens/setup/update/readyLabel.ts";

const manifestWith = (approvals: number, maxChangedLines: number, maxChangedFiles: number, protectedPaths: string[]) => ({
  slopbot: { readyLabel: { enabled: true, approvals, maxChangedLines, maxChangedFiles, protectedPaths } },
});

describe("ready-label summary", () => {
  it("uses the singular for a one-line, one-file limit, the smallest settings allowed", () => {
    expect(readySummary(manifestWith(1, 1, 1, ["docs/"]))).toBe("On: 1 approval, at most 1 line in 1 file, 1 extra protected path");
  });

  it("keeps the plural above one", () => {
    expect(readySummary(manifestWith(2, 2, 2, ["docs/", "src/"]))).toBe("On: 2 approvals, at most 2 lines in 2 files, 2 extra protected paths");
  });
});
