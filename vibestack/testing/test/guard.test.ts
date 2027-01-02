import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

describe("shellWrites", () => {
  it("counts >&file as a write, like &>file and >file", () => {
    expect(shellWrites("echo x >&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >& gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x >>&gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x &>gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });

  it("does not count descriptor duplication or closing as a write", () => {
    expect(shellWrites("echo x 2>&1", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >& 2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x 1>&2-", "/repo")).toEqual([]);
    expect(shellWrites("echo x >&2-foo", "/repo")).toEqual(["/repo/2-foo"]);
  });

  it("resolves writes after cd options in the directory cd names", () => {
    expect(shellWrites("cd -P gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -L gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd -- gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && echo x > f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("decide remote commands", () => {
  it("asks before destructive remote subcommands in every entry form", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    for (const sub of ["destroy", "setup", "add ssh box", "enable", "disable", "gc --yes"]) {
      expect(kind(`vibestack-remote ${sub}`)).toBe("ask");
      expect(kind(`vibestack remote ${sub}`)).toBe("ask");
      expect(kind(`spec remote ${sub}`)).toBe("ask");
      expect(kind(`pnpm exec vibestack remote ${sub}`)).toBe("ask");
    }
    expect(kind("vibestack remote status")).toBe("allow");
    expect(kind("vibestack remote gc")).toBe("allow");
  });
});

describe("shell comments", () => {
  it("does not count commented-out redirects or deletes as writes", () => {
    expect(shellWrites("echo ok # > gen/f", "/repo")).toEqual([]);
    expect(shellWrites("echo a#b > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("echo '# > gen/f'", "/repo")).toEqual([]);
    expect(shellWrites("echo ok # note\necho x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});

describe("shellWrites release, changelog or version tools", () => {
  it("counts the file a release, changelog or version tool writes", () => {
    expect(shellWrites("git-cliff --output gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("git-chglog -o gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("auto-changelog --output gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("github-changelog-generator --output gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("conventional-changelog -p angular -i gen/CHANGELOG.md -s -r 0", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("conventional-changelog -p angular -o gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("goreleaser build --single-target --output gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("gh release download v1.2.3 --dir gen/assets", "/repo")).toEqual(["/repo/gen/assets"]);
    expect(shellWrites("cosign sign-blob --output-signature gen/app.sig --output-certificate gen/app.pem app", "/repo")).toEqual(["/repo/gen/app.sig", "/repo/gen/app.pem"]);
    expect(shellWrites("minisign -S -s minisign.key -m app.tar.gz -x gen/app.tar.gz.minisig", "/repo")).toEqual(["/repo/gen/app.tar.gz.minisig"]);
    expect(shellWrites("minisign -G -p gen/minisign.pub -s gen/minisign.key", "/repo")).toEqual(["/repo/gen/minisign.pub", "/repo/gen/minisign.key"]);
    expect(shellWrites("syft packages dir:. -o spdx-json=gen/sbom.json", "/repo")).toEqual(["/repo/gen/sbom.json"]);
    expect(shellWrites("cyclonedx-npm --output-file gen/bom.json", "/repo")).toEqual(["/repo/gen/bom.json"]);
    expect(shellWrites("cdxgen -o gen/bom.json .", "/repo")).toEqual(["/repo/gen/bom.json"]);
    expect(shellWrites("oras pull ghcr.io/example/app:v1 --output gen/artifact", "/repo")).toEqual(["/repo/gen/artifact"]);
    expect(shellWrites("gitversion /outputfile:gen/version.json", "/repo")).toEqual(["/repo/gen/version.json"]);
    expect(shellWrites("sudo git-cliff --output gen/CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
    expect(shellWrites("cd gen && git-cliff --output CHANGELOG.md", "/repo")).toEqual(["/repo/gen/CHANGELOG.md"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("semantic-release", "/repo")).toEqual([]);
    expect(shellWrites("changeset version", "/repo")).toEqual([]);
    expect(shellWrites("changeset add", "/repo")).toEqual([]);
    expect(shellWrites("npm version minor", "/repo")).toEqual([]);
    expect(shellWrites("poetry version minor", "/repo")).toEqual([]);
    expect(shellWrites("gh release create v1.2.3 gen/app.tar.gz", "/repo")).toEqual([]);
    expect(shellWrites("goreleaser release", "/repo")).toEqual([]);
    expect(shellWrites("git-cliff", "/repo")).toEqual([]);
  });
});
