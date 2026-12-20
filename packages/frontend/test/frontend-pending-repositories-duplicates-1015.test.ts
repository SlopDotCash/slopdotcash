import { describe, expect, it } from "vitest";
import { pendingRepositories } from "../src/screens/setup/update/revision.ts";

const docs = {
  entry: { id: "octo-org/engine-docs", displayName: "octo-org/engine-docs", githubUrl: "https://github.com/octo-org/engine-docs", description: "Documentation for the engine project.", integrationBranch: "main", githubId: "4242", nodeId: "R_kgDOdocs" },
  ownDescription: false,
};

describe("pending repositories draft", () => {
  it("keeps a single added repository", () => {
    expect(pendingRepositories(JSON.stringify([docs]))).toHaveLength(1);
  });

  it("discards a draft listing the same repository twice", () => {
    expect(pendingRepositories(JSON.stringify([docs, docs]))).toEqual([]);
    const renamed = { ...docs, entry: { ...docs.entry, id: "octo-org/engine-handbook", displayName: "octo-org/engine-handbook", githubUrl: "https://github.com/octo-org/engine-handbook" } };
    expect(pendingRepositories(JSON.stringify([docs, renamed]))).toEqual([]);
  });
});
