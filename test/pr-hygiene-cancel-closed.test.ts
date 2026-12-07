import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const workflow = readFileSync(
  new URL("../.github/workflows/pr-hygiene.yml", import.meta.url),
  "utf8",
);
const cancelClosed = workflow.slice(
  workflow.indexOf("  cancel-closed:"),
  workflow.indexOf("  unsafe-destination-transitions:"),
);

describe("pr-hygiene cancel-closed (\"Cancel CI for the closed pull request\")", () => {
  test("lists every non-completed workflow run status", () => {
    expect(cancelClosed).toContain(
      "for status in in_progress queued waiting requested pending; do",
    );
  });

  test("paginates the run listing instead of reading one page", () => {
    expect(cancelClosed).toContain("gh api --paginate");
    expect(cancelClosed).toContain("per_page=100");
    expect(cancelClosed).not.toContain("per_page=30");
  });
});
