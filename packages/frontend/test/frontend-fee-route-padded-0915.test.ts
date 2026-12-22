// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { feeRoute } from "../src/screens/fee/record.ts";

describe("fee route recording spelling", () => {
  it("names the same pull request for a padded route as for an ordinary one", () => {
    expect(feeRoute(" SlopDotCash ", " slopdotcash ", " 18082 ")).toEqual(feeRoute("SlopDotCash", "slopdotcash", "18082"));
    expect(feeRoute("SlopDotCash", "slopdotcash", "18082")).toBeDefined();
  });

  it("still names no pull request for a dot repository", () => {
    expect(feeRoute(" SlopDotCash ", " .. ", " 18082 ")).toBeUndefined();
  });
});
