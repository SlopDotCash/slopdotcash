// spec/settlement/prizePots.md, "Story: Create a prize pot"
import { describe, expect, it } from "vitest";
import { listedRepositoryIn } from "../src/prizes/record.ts";

const manifest = (githubId: unknown) =>
  JSON.stringify({ repositories: [{ id: "a/b", githubId: 1 }, { id: "o/r", githubId }] });

describe("listed repository", () => {
  it("refuses a GitHub id that is not a positive whole number", () => {
    expect(listedRepositoryIn(manifest(-1), "o/r")).toBeUndefined();
    expect(listedRepositoryIn(manifest(1.5), "o/r")).toBeUndefined();
    expect(listedRepositoryIn(manifest(0), "o/r")).toBeUndefined();
    expect(listedRepositoryIn(manifest("0"), "o/r")).toBeUndefined();
    expect(listedRepositoryIn(manifest("001"), "o/r")).toBeUndefined();
    expect(listedRepositoryIn(manifest(42), "o/r")).toEqual({ fullName: "o/r", githubId: "42" });
    expect(listedRepositoryIn(manifest("42"), "o/r")).toEqual({ fullName: "o/r", githubId: "42" });
  });
});
