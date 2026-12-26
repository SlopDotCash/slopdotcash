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

describe("shellWrites csv-tsv", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("qsv select name,age -o gen/out.csv data.csv", "/repo")).toEqual(["/repo/gen/out.csv"]);
    expect(shellWrites("qsv stats data.csv -o gen/stats.csv", "/repo")).toEqual(["/repo/gen/stats.csv"]);
    expect(shellWrites("qsv frequency data.csv --output gen/frequency.csv", "/repo")).toEqual(["/repo/gen/frequency.csv"]);
    expect(shellWrites("xsv select name,age -o gen/out.csv data.csv", "/repo")).toEqual(["/repo/gen/out.csv"]);
    expect(shellWrites("xsv sort data.csv -o gen/sorted.csv", "/repo")).toEqual(["/repo/gen/sorted.csv"]);
    expect(shellWrites("csvtk cut -f name,age -o gen/out.csv data.csv", "/repo")).toEqual(["/repo/gen/out.csv"]);
    expect(shellWrites("csvtk stats data.csv --out-file gen/stats.txt", "/repo")).toEqual(["/repo/gen/stats.txt"]);
    expect(shellWrites("csvtk freq -f city -o gen/frequency.csv data.csv", "/repo")).toEqual(["/repo/gen/frequency.csv"]);
    expect(shellWrites("cd gen && qsv select name -o out.csv ../data.csv", "/repo")).toEqual(["/repo/gen/out.csv"]);
    expect(shellWrites("sudo csvtk cut -f name -o gen/out.csv data.csv", "/repo")).toEqual(["/repo/gen/out.csv"]);
    expect(shellWrites("qsv --help", "/repo")).toEqual([]);
    expect(shellWrites("xsv headers data.csv", "/repo")).toEqual([]);
    expect(shellWrites("qsv select name -o - data.csv", "/repo")).toEqual([]);
    expect(shellWrites("csvtk cut -f name -o /dev/null data.csv", "/repo")).toEqual([]);
    expect(shellWrites("xsv select name -o https://example.com/out.csv data.csv", "/repo")).toEqual([]);
    expect(shellWrites("qsv stats data.csv -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
