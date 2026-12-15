import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

describe("shellWrites strip", () => {
  it("counts the operands strip rewrites in place", () => {
    expect(shellWrites("strip gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("strip -s gen/a gen/b", "/repo")).toEqual(["/repo/gen/a", "/repo/gen/b"]);
    expect(shellWrites("strip gen/f -s", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("strip -R .comment gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("strip -sR.comment gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("strip --remove-section .comment gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("strip --strip-a --verb gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("strip -K main --keep-section=.text gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("strip -- -s", "/repo")).toEqual(["/repo/-s"]);
    expect(shellWrites("strip -", "/repo")).toEqual(["/repo/-"]);
    expect(shellWrites("sudo strip gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd spec && strip lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
  });

  it("counts only the -o file when strip names one", () => {
    expect(shellWrites("strip -o spec/lock.json in.o", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("strip -ospec/lock.json in.o", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("strip -so spec/lock.json in.o", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("strip --output-file=spec/lock.json in.o", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("strip -o a -o spec/lock.json in.o", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("strip -o spec/lock.json -o a in.o", "/repo")).toEqual(["/repo/a"]);
    expect(shellWrites("strip -o -s in.o", "/repo")).toEqual(["/repo/-s"]);
  });

  it("expands a strip @file the way binutils does", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "guard-strip-"));
    try {
      fs.writeFileSync(path.join(dir, "opts"), "-o spec/lock.json in.o\n");
      fs.writeFileSync(path.join(dir, "cycle"), "@cycle\n");
      fs.mkdirSync(path.join(dir, "sub"));
      expect(shellWrites("strip @opts", dir)).toEqual([path.join(dir, "spec/lock.json")]);
      expect(shellWrites("strip @missing gen/f", dir)).toEqual([path.join(dir, "@missing"), path.join(dir, "gen/f")]);
      expect(shellWrites("strip f @cycle", dir)).toEqual([]);
      expect(shellWrites("strip f @sub", dir)).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("does not count a strip command that writes nothing", () => {
    for (const command of [
      "strip --help gen/f", "strip gen/f --help", "strip -h gen/f", "strip -H gen/f", "strip -sh gen/f",
      "strip --version gen/f", "strip -V gen/f", "strip --info gen/f", "strip --bogus gen/f",
      "strip -Z gen/f", "strip --strip gen/f", "strip --ve gen/f", "strip --keep-sectio=.text gen/f",
      "strip --strip-all=x gen/f", "strip -s=x gen/f", "strip", "strip -s", "strip -o out",
      "strip -o out a b", "strip -R", "strip gen/f -R", "strip --keep-section gen/f",
      "strip -o '' gen/f", "strip -o out in.o --bogus", "strip --output gen/f",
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
