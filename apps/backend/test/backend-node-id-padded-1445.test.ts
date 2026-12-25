import { describe, expect, it } from "vitest";
import { githubUserIdFromNodeId } from "../src/projects/nodeId.ts";

describe("github node id spelling reading", () => {
  it("reads a padded node id as that node", () => {
    expect(githubUserIdFromNodeId("MDQ6VXNlcjEyMzQ1")).toBe(12345n);
    expect(githubUserIdFromNodeId(" MDQ6VXNlcjEyMzQ1 ")).toBe(12345n);
    expect(githubUserIdFromNodeId("\nMDQ6VXNlcjEyMzQ1\t")).toBe(12345n);
    expect(githubUserIdFromNodeId("not a node")).toBe(0n);
    expect(githubUserIdFromNodeId("")).toBe(0n);
  });
});
