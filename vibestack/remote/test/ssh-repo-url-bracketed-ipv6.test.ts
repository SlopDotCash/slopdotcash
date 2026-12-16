import { describe, expect, it } from "vitest";
import { repoUrl, type SshTarget } from "../ssh.ts";

const target = (host: string): SshTarget => ({
  host, port: 2222, user: "git", identityFile: null, hostKeyAlias: null, knownHostsFile: null,
});

describe("repoUrl", () => {
  it("brackets an IPv6 host once", () => {
    expect(repoUrl(target("[::1]"), "repo")).toBe("ssh://git@[::1]:2222/~/.vibestack/repos/repo.git");
    expect(repoUrl(target("::1"), "repo")).toBe("ssh://git@[::1]:2222/~/.vibestack/repos/repo.git");
    expect(repoUrl(target("example.com"), "repo")).toBe("ssh://git@example.com:2222/~/.vibestack/repos/repo.git");
  });
});
