// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { normalizeRepositoryInput } from "../src/flows/projects/proposal.ts";

describe("proposal repository input", () => {
  it('reads a GitHub clone address that names its default port (spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1")', () => {
    expect(normalizeRepositoryInput("https://github.com:443/slop/tool")).toBe("slop/tool");
    expect(normalizeRepositoryInput("http://github.com:80/slop/tool.git")).toBe("slop/tool");
    expect(normalizeRepositoryInput("ssh://git@github.com:22/slop/tool.git")).toBe("slop/tool");
    expect(normalizeRepositoryInput("ssh://git@ssh.github.com:443/slop/tool.git")).toBe("slop/tool");
    expect(normalizeRepositoryInput("https://github.com:8443/slop/tool")).toBe("https://github.com:8443/slop/tool");
    expect(normalizeRepositoryInput("ssh://git@github.com:2222/slop/tool")).toBe("ssh://git@github.com:2222/slop/tool");
  });
});
