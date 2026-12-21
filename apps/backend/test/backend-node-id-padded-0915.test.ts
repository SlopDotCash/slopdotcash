// spec/backend/projectRegistry.md, "Each permanent repository id and each path key belongs to at most one project"
import { describe, expect, it } from "vitest";
import { githubUserIdFromNodeId } from "../src/projects/nodeId.ts";

describe("node id reading", () => {
  it("reads a padded node id as its user", () => {
    expect(githubUserIdFromNodeId(" MDQ6VXNlcjEyMw== ")).toBe(123n);
    expect(githubUserIdFromNodeId(" not-a-node-id ")).toBe(0n);
    expect(githubUserIdFromNodeId("  ")).toBe(0n);
  });
});
