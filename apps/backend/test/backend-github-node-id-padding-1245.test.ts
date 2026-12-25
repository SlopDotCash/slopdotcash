// spec/backend/projects.md, "Authority is one read bound to the acting account and the stored repository"
import { describe, expect, it } from "vitest";
import { githubUserIdFromNodeId } from "../src/projects/nodeId.ts";

describe("github node id spelling reading", () => {
  it("reads a padded legacy node id as that user", () => {
    expect(githubUserIdFromNodeId("MDQ6VXNlcjE=")).toBe(1n);
    expect(githubUserIdFromNodeId(" MDQ6VXNlcjE= ")).toBe(1n);
    expect(githubUserIdFromNodeId("MDQ6VXNlcjE")).toBe(0n);
    expect(githubUserIdFromNodeId("not-a-node-id")).toBe(0n);
    expect(githubUserIdFromNodeId("")).toBe(0n);
  });
});
