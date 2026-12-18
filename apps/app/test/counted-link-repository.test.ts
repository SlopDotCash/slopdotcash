// spec/app/index.md, "A counted link forwards to its page and passes its source on"
import { describe, expect, it } from "vitest";
import { countedLinkTarget } from "../src/worker/countedLink.ts";

describe("countedLinkTarget", () => {
  it("forwards only a link that names an owner and a repository", () => {
    expect(countedLinkTarget("/list/SlopDotCash/slopdotcash", "")).toBe("https://slop.cash/projects/new?repo=SlopDotCash%2Fslopdotcash&src=list");
    expect(countedLinkTarget("/list/../..", "")).toBeUndefined();
    expect(countedLinkTarget("/list/-/-", "")).toBeUndefined();
    expect(countedLinkTarget("/bet/list/../..", "")).toBeUndefined();
  });
  it("keeps the 39-character owner boundary on both repository routes", () => {
    const acceptedOwner = "A".repeat(39);
    const invalidOwner = "A".repeat(40);
    expect(countedLinkTarget(`/list/${acceptedOwner}/Repo.Name`, "")).toBe(`https://slop.cash/projects/new?repo=${acceptedOwner}%2FRepo.Name&src=list`);
    expect(countedLinkTarget(`/list/${invalidOwner}/repo`, "")).toBeUndefined();
    expect(countedLinkTarget(`/bet/spons-pool/${acceptedOwner}/Repo.Name`, "")).toBe(`https://slop.cash/projects/new?repo=${acceptedOwner}%2FRepo.Name&src=spons-pool`);
    expect(countedLinkTarget(`/bet/spons-pool/${invalidOwner}/repo`, "")).toBeUndefined();
  });
});
