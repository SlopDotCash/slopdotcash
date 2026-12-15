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

describe("curl and wget download files in the guard", () => {
  it("counts curl's remote name, cookie jar and header dump as writes", () => {
    expect(shellWrites("cd spec && curl -O https://example.com/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("cd spec && curl -sLO https://example.com/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("cd spec && curl --remote-name https://example.com/lock.json?x=1", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("curl --output-dir spec -O https://example.com/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("curl --output-dir=spec -O https://example.com/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("curl -c spec/lock.json https://example.com/", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("curl --cookie-jar=spec/lock.json https://example.com/", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("curl -D spec/lock.json https://example.com/", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("curl -sDspec/lock.json https://example.com/", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("curl --remote-name-all https://example.com/a.txt https://example.com/b.txt", "/repo")).toEqual(["/repo/a.txt", "/repo/b.txt"]);
  });

  it("counts wget's default download name, under -P, as a write", () => {
    expect(shellWrites("cd spec && wget https://example.com/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("wget -P spec https://example.com/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("wget --directory-prefix=spec https://example.com/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("wget -P gen https://example.com/", "/repo")).toEqual(["/repo/gen/index.html"]);
    expect(shellWrites("cd spec && wget 'https://example.com/lock.json?x=1'", "/repo")).toEqual(["/repo/spec/lock.json?x=1"]);
  });

  it("does not count downloads to standard output, reads, or server-chosen names", () => {
    expect(shellWrites("curl https://example.com/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("curl -c - -D - https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("curl -H 'X-Mode: -O' https://example.com/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("curl -d @spec/lock.json https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("curl -OJ https://example.com/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("wget -O - https://example.com/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("wget --spider https://example.com/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("wget -r https://example.com/lock.json", "/repo")).toEqual([]);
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
