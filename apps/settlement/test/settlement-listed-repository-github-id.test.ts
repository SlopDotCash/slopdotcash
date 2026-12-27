// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { assert, describe, it } from "@effect/vitest";
import { listedRepositoryIn } from "../src/prizes/record.ts";

const manifest = (githubId: unknown): string => JSON.stringify({
  listingTier: "listed",
  authority: { repositoryId: "999" },
  repositories: [{ id: "owner/main" }, { id: "owner/other", githubId }],
});

describe("listed repository github id", () => {
  it("accepts a canonical positive id as a string or a number", () => {
    assert.deepStrictEqual(listedRepositoryIn(manifest("123"), "owner/other"), { fullName: "owner/other", githubId: "123" });
    assert.deepStrictEqual(listedRepositoryIn(manifest(123), "owner/other"), { fullName: "owner/other", githubId: "123" });
  });

  it("refuses a non-canonical id that would name the same repository twice", () => {
    for (const githubId of ["0123", "0", "-1", "1.5", 1.5, " 123", "123 ", "+123", "1e3", 0, -5, ""]) {
      assert.strictEqual(listedRepositoryIn(manifest(githubId), "owner/other"), undefined, JSON.stringify(githubId));
    }
  });
});
