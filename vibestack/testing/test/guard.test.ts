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

describe("shellWrites gtags", () => {
  it("counts the tag files a gtags run writes in dbpath", () => {
    const inGen = ["/repo/gen/GTAGS", "/repo/gen/GRTAGS", "/repo/gen/GPATH"];
    expect(shellWrites("gtags", "/repo")).toEqual(["/repo/GTAGS", "/repo/GRTAGS", "/repo/GPATH"]);
    expect(shellWrites("gtags gen", "/repo")).toEqual(inGen);
    expect(shellWrites("gtags -v -f gtags.files gen", "/repo")).toEqual(inGen);
    expect(shellWrites("gtags -ciq --compact --incremental gen", "/repo")).toEqual(inGen);
    expect(shellWrites("gtags --single-update src/main.c gen", "/repo")).toEqual(inGen);
    expect(shellWrites("gtags -C src gen", "/repo")).toEqual(["/repo/src/gen/GTAGS", "/repo/src/gen/GRTAGS", "/repo/src/gen/GPATH"]);
    expect(shellWrites("gtags --directory=src gen", "/repo")).toEqual(["/repo/src/gen/GTAGS", "/repo/src/gen/GRTAGS", "/repo/src/gen/GPATH"]);
    expect(shellWrites("npx gtags gen", "/repo")).toEqual(inGen);
    expect(shellWrites("pnpm exec gtags gen", "/repo")).toEqual(inGen);
    expect(shellWrites("/usr/bin/gtags gen", "/repo")).toEqual(inGen);
    expect(shellWrites("cd gen && gtags", "/repo")).toEqual(inGen);
  });

  it("does not count gtags forms that print, dump, move the output, or are not claimed", () => {
    for (const line of [
      "gtags --help",
      "gtags --version",
      "gtags --config",
      "gtags -d GTAGS",
      "gtags --dump=GTAGS",
      "gtags -I gen",
      "gtags -O gen",
      "gtags --explain gen",
      "gtags --unknown gen",
      "gtags -f",
      "gtags gen extra",
      "gtags gen -v",
      "gtags -- gen",
      "gtags 'gen/*'",
      "gtags $HOME/gen",
      "echo gtags gen",
    ]) {
      expect(shellWrites(line, "/repo")).toEqual([]);
    }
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
