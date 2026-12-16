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

describe("shellWrites pandoc", () => {
  it("counts the output, log and extracted-media files pandoc writes", () => {
    expect(shellWrites("pandoc -o spec/lock.json in.md", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("pandoc --output=gen/out.html in.md", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("pandoc --output gen/out.html in.md", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("pandoc -sogen/out.html in.md", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("pandoc --log=gen/pandoc.log in.md", "/repo")).toEqual(["/repo/gen/pandoc.log"]);
    expect(shellWrites("pandoc --extract-media=test/traces in.md", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("cd spec && pandoc -o lock.json ../in.md", "/repo")).toEqual(["/repo/spec/lock.json"]);
  });

  it("counts only the last output pandoc names, and nothing for stdout, inputs or option values", () => {
    expect(shellWrites("pandoc -o first.html -o gen/last.html in.md", "/repo")).toEqual(["/repo/gen/last.html"]);
    expect(shellWrites("pandoc -o - in.md", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md", "/repo")).toEqual([]);
    expect(shellWrites("pandoc --metadata title=-o --variable out=gen/x in.md", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -f markdown -t html in.md", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -- -o", "/repo")).toEqual([]);
    expect(shellWrites("pandoc --help -o gen/out.html", "/repo")).toEqual([]);
  });
});
