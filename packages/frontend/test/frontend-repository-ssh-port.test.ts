// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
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
    expect(normalizeRepositoryInput("ssh://git@github.com:65535/slop/tool.git")).toBe("slop/tool");
    for (const pasted of [
      "ssh://git@gitlab.com:22/slop/tool.git",
      "ssh://git@github.com:0/slop/tool.git",
      "ssh://git@github.com:65536/slop/tool.git",
      "ssh://git@github.com:99999/slop/tool.git",
    ]) {
      expect(normalizeRepositoryInput(pasted)).not.toBe("slop/tool");
    }
  });
});
