// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { feeRoute } from "../src/screens/fee/record.ts";
describe("fee route owner and repo", () => {
  it("refuses an owner or repo GitHub cannot have", () => {
    expect(feeRoute("alice-", "repo", "1")).toBeUndefined();
    expect(feeRoute("alice--bob", "repo", "1")).toBeUndefined();
    expect(feeRoute("alice", "...", "1")).toBeUndefined();
    expect(feeRoute("alice", "..", "1")).toBeUndefined();
  });
  it("still routes an ordinary owner and repo as before", () => {
    expect(feeRoute("alice-bob", "repo.js", "12")).toEqual({ owner: "alice-bob", repo: "repo.js", number: 12 });
    expect(feeRoute("alice", "repo", "1")).toEqual({ owner: "alice", repo: "repo", number: 1 });
  });
});
