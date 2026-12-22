// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { feeRepository } from "../src/screens/fee/record.ts";

const boot = (name: string, slug: string) => ({
  freshness: undefined,
  error: undefined,
  projects: [{
    name,
    slug,
    authority: { repositoryId: "123456" },
    repositories: [{ id: "Owner/Repo", aliases: [] }],
  }],
}) as never;

describe("fee repository name and slug recording spelling", () => {
  it("reads a padded project name and slug the same as ordinary ones", () => {
    expect(feeRepository({ owner: "Owner", repo: "Repo", number: 7 }, boot(" Demo ", " demo ")))
      .toEqual(feeRepository({ owner: "Owner", repo: "Repo", number: 7 }, boot("Demo", "demo")));
    expect(feeRepository({ owner: "Owner", repo: "Repo", number: 7 }, boot("Demo", "demo"))?.projectName).toBe("Demo");
  });

  it("still recognises no repository for an unknown repo", () => {
    expect(feeRepository({ owner: "Owner", repo: "Other", number: 7 }, boot(" Demo ", " demo "))).toBeUndefined();
  });
});
