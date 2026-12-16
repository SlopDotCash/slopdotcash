import { describe, expect, it } from "vitest";
import { settledActors } from "../src/score/assemble/actors.vibe";

const emptyCollection = {
  work: { outcomes: [], closedUnmergedPullRequests: [] },
  openPullRequests: [],
  openIssues: [],
};

describe("settled actors", () => {
  it("a weight settles to the actor login even when the weight comes first", () => {
    const snapshot = {
      weights: [{ actorNodeId: "U1", actorLogin: "old-name" }],
      actors: [{ id: "U1", login: "new-name", avatarUrl: "", url: "", kind: "User" }],
    };
    const settled = settledActors(snapshot, emptyCollection as never);
    expect(settled.weights[0]?.actorLogin).toBe("new-name");
    expect(settled.actors[0]?.login).toBe("new-name");
  });
});
