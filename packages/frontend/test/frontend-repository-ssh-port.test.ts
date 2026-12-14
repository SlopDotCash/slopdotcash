import { describe, expect, it } from "vitest";
import { normalizeRepositoryInput, validRepositoryPath } from "../src/flows/projects/proposal.ts";

describe("frontend repository input normalization", () => {
  it("a GitHub SSH address naming its port still names its repository", () => {
    for (const pasted of [
      "ssh://git@github.com:22/slop/tool.git",
      "ssh://git@ssh.github.com:443/slop/tool.git",
      "git@github.com:slop/tool.git",
    ]) {
      expect(normalizeRepositoryInput(pasted)).toBe("slop/tool");
      expect(validRepositoryPath(normalizeRepositoryInput(pasted))).toBe(true);
    }
    expect(normalizeRepositoryInput("ssh://git@gitlab.com:22/slop/tool.git")).not.toBe("slop/tool");
  });
});
