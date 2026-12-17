import { describe, expect, it } from "vitest";
import { draftOf } from "../src/screens/setup/update/readyLabel.ts";
describe("padded ready label", () => {
  it("a padded or cased ready label still reads as on", () => {
    const draft = { readyApprovals: "1", readyMaxLines: "10", readyMaxFiles: "2", readyProtectedPaths: "" };
    expect(draftOf({ ...draft, readyLabel: " True " }).enabled).toBe(true);
    expect(draftOf({ ...draft, readyLabel: "false" }).enabled).toBe(false);
  });
});
