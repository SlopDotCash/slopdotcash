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

describe("shellWrites downloaders", () => {
  const url = "https://example.com/dist/f.ts";

  it("counts the file curl is told to write, and the name -O takes from the URL", () => {
    expect(shellWrites(`curl -o gen/f.ts ${url}`, "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites(`curl -sLo gen/f.ts ${url}`, "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites(`curl --output-dir gen -O ${url}`, "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites(`curl -O ${url} -O https://example.com/g.ts`, "/repo")).toEqual(["/repo/f.ts", "/repo/g.ts"]);
    expect(shellWrites(`curl -c gen/cookies.txt ${url}`, "/repo")).toEqual(["/repo/gen/cookies.txt"]);
  });

  it("does not count curl writing to stdout, or option values as files", () => {
    expect(shellWrites(`curl ${url}`, "/repo")).toEqual([]);
    expect(shellWrites(`curl -o - ${url}`, "/repo")).toEqual([]);
    expect(shellWrites(`curl -H "X-File: gen/f.ts" --referer gen/f.ts ${url}`, "/repo")).toEqual([]);
    expect(shellWrites(`curl -O https://example.com/dist/`, "/repo")).toEqual([]);
  });

  it("counts where wget, aria2c and axel put a download by default", () => {
    expect(shellWrites(`wget -P gen ${url}`, "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites(`wget -O gen/f.ts ${url}`, "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("wget https://example.com/", "/repo")).toEqual(["/repo/index.html"]);
    expect(shellWrites(`aria2c -d gen ${url}`, "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites(`axel -o gen/ ${url}`, "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites(`cd gen && wget ${url}`, "/repo")).toEqual(["/repo/gen/f.ts"]);
  });

  it("counts the directory when the written name cannot be told from the command line", () => {
    expect(shellWrites("wget -r -P gen https://example.com/", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("wget -i urls.txt -P gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("aria2c -d gen magnet:?xt=urn:btih:abc", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("gh release download v1 -D gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count a spider, a dry run or a download to stdout", () => {
    expect(shellWrites(`wget --spider ${url}`, "/repo")).toEqual([]);
    expect(shellWrites(`wget -O - ${url}`, "/repo")).toEqual([]);
    expect(shellWrites(`aria2c --dry-run -d gen ${url}`, "/repo")).toEqual([]);
    expect(shellWrites("gh release download -O -", "/repo")).toEqual([]);
  });

  it("counts an http or xh download only when one is asked for", () => {
    expect(shellWrites(`http --download --output gen/f.ts ${url}`, "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites(`xh -d --download-dir gen ${url}`, "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites(`http ${url}`, "/repo")).toEqual([]);
    expect(shellWrites(`http --offline --download -o gen/f.ts ${url}`, "/repo")).toEqual([]);
  });

  it("counts the directory a clone writes, named or taken from the repository", () => {
    expect(shellWrites("git clone https://example.com/repo.git gen/repo", "/repo")).toEqual(["/repo/gen/repo"]);
    expect(shellWrites("cd gen && git clone https://example.com/repo.git", "/repo")).toEqual(["/repo/gen/repo"]);
    expect(shellWrites("git -C gen clone https://example.com/repo.git", "/repo")).toEqual(["/repo/gen/repo"]);
    expect(shellWrites("git clone --bare https://example.com/repo.git", "/repo")).toEqual(["/repo/repo.git"]);
    expect(shellWrites("gh repo clone owner/repo gen/repo", "/repo")).toEqual(["/repo/gen/repo"]);
    expect(shellWrites("git status", "/repo")).toEqual([]);
  });
});
