// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { feeRepository } from "../src/screens/fee/record.ts";

const boot = (repositoryId: string) => ({
  freshness: undefined,
  error: undefined,
  projects: [{
    name: "Demo",
    slug: "demo",
    authority: { repositoryId },
    repositories: [{ id: "Owner/Repo", aliases: [] }],
  }],
}) as never;

describe("fee repository recording spelling", () => {
  it("recognises a padded route and repository id the same as ordinary ones", () => {
    expect(feeRepository({ owner: " Owner ", repo: " Repo ", number: 7 }, boot(" 123456 ")))
      .toEqual(feeRepository({ owner: "Owner", repo: "Repo", number: 7 }, boot("123456")));
    expect(feeRepository({ owner: "Owner", repo: "Repo", number: 7 }, boot("123456"))).toBeDefined();
  });

  it("still recognises no repository for an unknown repo", () => {
    expect(feeRepository({ owner: " Owner ", repo: " Other ", number: 7 }, boot("123456"))).toBeUndefined();
  });
});
