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

describe("shellWrites makeindex", () => {
  it("counts the output index and transcript a makeindex run writes", () => {
    const cases: Record<string, string[]> = {
      "makeindex book.idx": ["/repo/book.ind", "/repo/book.ilg"],
      "makeindex book": ["/repo/book.ind", "/repo/book.ilg"],
      "makeindex -o gen/book.ind src/book.idx": ["/repo/gen/book.ind"],
      "makeindex -ogen/book.ind -tgen/book.ilg src/book.idx": ["/repo/gen/book.ind", "/repo/gen/book.ilg"],
      "makeindex -t gen/book.ilg book.idx": ["/repo/book.ind", "/repo/gen/book.ilg"],
      "makeindex -s book.ist -o gen/book.ind -p odd book": ["/repo/gen/book.ind", "/repo/book.ilg"],
      "makeindex -cglqrLT -p 3 book.idx other.idx": ["/repo/book.ind", "/repo/book.ilg"],
      "makeindex book.idx -o gen/book.ind": ["/repo/gen/book.ind", "/repo/book.ilg"],
      "makeindex -o gen/old.ind -o gen/book.ind book.idx": ["/repo/gen/book.ind", "/repo/book.ilg"],
      "makeindex -i -o gen/book.ind": ["/repo/gen/book.ind"],
      "makeindex -i -t gen/book.ilg": ["/repo/gen/book.ilg"],
      "npx makeindex book.idx": ["/repo/book.ind", "/repo/book.ilg"],
      "pnpm exec makeindex -o gen/book.ind src/book.idx": ["/repo/gen/book.ind"],
      "/usr/bin/makeindex book.idx": ["/repo/book.ind", "/repo/book.ilg"],
      "cd gen && makeindex book.idx": ["/repo/gen/book.ind", "/repo/gen/book.ilg"],
    };
    for (const [command, expected] of Object.entries(cases)) expect(shellWrites(command, "/repo")).toEqual(expected);
  });

  it("does not count makeindex forms that write nothing it can name", () => {
    for (const command of [
      "makeindex",
      "makeindex -i",
      "makeindex -i book.idx",
      "makeindex src/book.idx",
      "makeindex --help book.idx",
      "makeindex -h book.idx",
      "makeindex -x book.idx",
      "makeindex -o",
      "makeindex -p sideways book.idx",
      "makeindex -o 'gen/*.ind' book.idx",
      "makeindex '*.idx'",
      "echo makeindex book.idx",
    ]) expect(shellWrites(command, "/repo")).toEqual([]);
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
