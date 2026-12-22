// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { pullRequestSubject } from "../src/screens/fee/record.ts";

describe("pull request subject recording spelling", () => {
  it("recognises a padded subject the same as an ordinary one", () => {
    expect(pullRequestSubject(" 123456 ", 18082)).toEqual(pullRequestSubject("123456", 18082));
    expect(pullRequestSubject("123456", 18082)).toBeDefined();
  });

  it("still recognises no subject for a repository id of zero", () => {
    expect(pullRequestSubject(" 0 ", 18082)).toBeUndefined();
  });
});
