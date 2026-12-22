// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { describe, expect, it } from "vitest";
import { checkRows, coverageRows, evidenceStateLabel, scanLabel } from "../src/screens/admin/vetting.ts";

describe("vetting label and row recording spelling", () => {
  it("reads a padded label the same as an ordinary one", () => {
    expect(scanLabel(" pending-review ")).toBe(scanLabel("pending-review"));
    expect(scanLabel("pending-review")).toBe("Pending review");
    expect(scanLabel(" pendingReview ")).toBe("Pending Review");
    expect(scanLabel(" custom--label ")).toBe("Custom label");
    expect(evidenceStateLabel(" Stored-Unverified ")).toBe("Unverified");
    expect(evidenceStateLabel(" Weird-State ")).toBe("weird state");
  });

  it("sorts padded finished coverage and checks last, under clean names", () => {
    const result = {
      coverage: { " deps ": { state: " Complete ", items: 2 }, tests: { state: "pending", items: 1 } },
      checks: { " lint ": " Passed ", types: "failed" },
    } as never;
    expect(coverageRows(result)).toEqual([["tests", { state: "pending", items: 1 }], ["deps", { state: "complete", items: 2 }]]);
    expect(checkRows(result)).toEqual([["types", "failed"], ["lint", "passed"]]);
  });
});
