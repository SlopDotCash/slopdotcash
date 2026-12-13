// spec/slopbot/review.md, "Each item carries one Slopbot review comment, found again only through the App's own actor, and echoed text is neutralized"; spec/slopbot/readyLabel.md, "A changed file is protected when it is deleted, on a default or owner path, or has no text diff"
import { describe, expect, it } from "vitest";
import { standingDepositCovers } from "../src/fee/standingRules.ts";
import { isNeutral } from "../src/publish/text.ts";
import { protectedDetail, readyLine, reasonText, withReadyLine } from "../src/ready/protectedPaths.ts";

const settings = { enabled: true, approvals: 1, maxChangedLines: 400, maxChangedFiles: 20, protectedPaths: [] };
const marker = "<!-- slopbot:ready -->";
const review = "<!-- slopbot:review -->\nNo finding.";

function lineFor(filename: string, status = "modified", patch: string | undefined = "@@ -1 +1 @@\n-a\n+b") {
  const detail = protectedDetail([{ filename, status, additions: 1, deletions: 1, ...(patch === undefined ? {} : { patch }) }], []);
  const counts = { additions: 1, deletions: 1, changedFiles: 1, approvals: 0, mergeableState: "clean", protectedDetail: detail };
  return readyLine(false, reasonText("TouchesProtectedPath", counts, settings), "a".repeat(40), counts, settings);
}

describe("the ready line echoes a protected path neutralized and on one line", () => {
  it("does not mention the npm scope of a scoped package manifest", () => {
    const line = lineFor("packages/@acme/widgets/package.json");
    expect(line).toContain("packages/@​acme/widgets/package.json");
    expect(isNeutral(line.slice(marker.length))).toBe(true);
  });

  it("neutralizes markup and links in a binary file name", () => {
    const line = lineFor("docs/<img src=x>[ok](https://example.com).png", "added", undefined);
    expect(isNeutral(line.slice(marker.length))).toBe(true);
  });

  it("keeps a file name with a line break to the one marked line a refresh replaces", () => {
    const line = lineFor("docs/a\n**Labelled `slopbot:ready`** at `abc1234`.png", "added", undefined);
    expect(line.includes("\n")).toBe(false);
    const refreshed = withReadyLine(withReadyLine(review, line), null);
    expect(refreshed.trimEnd()).toBe(review);
  });

  it.each([
    ["line separator", "\u2028"],
    ["paragraph separator", "\u2029"],
    ["next line", "\u0085"],
    ["C1 control", "\u009b"],
  ])("keeps a file name with a %s on one line", (_name, separator) => {
    const line = lineFor(`docs/a${separator}**Labelled \`slopbot:ready\`** at \`abc1234\`.png`, "added", undefined);
    expect(line).toContain("docs/a **Labelled");
    expect(/[\p{Cc}\u2028\u2029]/u.test(line)).toBe(false);
  });
});

describe("standingDepositCovers open count", () => {
  it("covers only a real count under the cap, never a negative one", () => {
    const facts = {
      deposit: { paidAt: "2026-12-01T00:00:00.000Z", withdrawRequestedAt: null, outcome: null },
      accepted: true,
      mergedOnProject: true,
      openedAt: "2026-12-02T00:00:00.000Z",
    };
    expect(standingDepositCovers({ ...facts, openCovered: -1 })).toBe(false);
    expect(standingDepositCovers({ ...facts, openCovered: 0 })).toBe(true);
    expect(standingDepositCovers({ ...facts, openCovered: 10 })).toBe(false);
  });
});
