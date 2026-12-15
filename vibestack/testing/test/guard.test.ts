import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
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

describe("shellWrites ranlib", () => {
  it("counts ranlib operands as writes", () => {
    expect(shellWrites("ranlib gen/lib.a", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ranlib -D gen/lib.a", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ranlib gen/a.a gen/b.a", "/repo")).toEqual(["/repo/gen/a.a", "/repo/gen/b.a"]);
    expect(shellWrites("ranlib gen/a.a -D gen/b.a", "/repo")).toEqual(["/repo/gen/a.a", "/repo/gen/b.a"]);
    expect(shellWrites("ranlib --plugin gen/p.so --target elf64 gen/lib.a", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ranlib --output=gen/out.a --record-libdeps gen/deps gen/lib.a", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ranlib --plug gen/p.so --tar elf64 --rec gen/deps gen/lib.a", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ranlib --plugin --help gen/lib.a", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ranlib -- -D", "/repo")).toEqual(["/repo/-D"]);
    expect(shellWrites("ranlib -", "/repo")).toEqual(["/repo/-"]);
    expect(shellWrites("sudo ranlib gen/lib.a", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("cd gen && ranlib lib.a", "/repo")).toEqual(["/repo/gen/lib.a"]);
  });

  it("still counts operands when ranlib would report an error", () => {
    for (const command of [
      "ranlib --bogus gen/lib.a",
      "ranlib -Z gen/lib.a",
      "ranlib --t gen/lib.a",
      "ranlib --help=x gen/lib.a",
      "ranlib --thin=x gen/lib.a",
      "ranlib gen/lib.a --plugin",
    ])
      expect(shellWrites(command, "/repo"), command).toEqual(["/repo/gen/lib.a"]);
  });

  it("writes nothing for help, version or a bare ranlib", () => {
    for (const command of [
      "ranlib --help gen/lib.a",
      "ranlib -h gen/lib.a",
      "ranlib -H gen/lib.a",
      "ranlib -Zh gen/lib.a",
      "ranlib --version gen/lib.a",
      "ranlib -v gen/lib.a",
      "ranlib -V gen/lib.a",
      "ranlib --hel gen/lib.a",
      "ranlib --vers gen/lib.a",
      "ranlib",
      "ranlib -D",
      "ranlib --plugin gen/f",
      "ranlib --target gen/f",
    ])
      expect(shellWrites(command, "/repo"), command).toEqual([]);
  });

  it("expands @files, and writes nothing for a cycle or a directory", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ranlib-"));
    try {
      fs.writeFileSync(path.join(dir, "opts"), "-D gen/lib.a 'gen/with space.a'\n");
      expect(shellWrites("ranlib @opts", dir)).toEqual([path.join(dir, "gen/lib.a"), path.join(dir, "gen/with space.a")]);
      expect(shellWrites("ranlib -- @opts", dir)).toEqual([
        path.join(dir, "-D"),
        path.join(dir, "gen/lib.a"),
        path.join(dir, "gen/with space.a"),
      ]);
      expect(shellWrites("ranlib @missing", dir)).toEqual([path.join(dir, "@missing")]);
      expect(shellWrites("ranlib @@opts", dir)).toEqual([path.join(dir, "@@opts")]);
      fs.writeFileSync(path.join(dir, "loop"), "@loop gen/lib.a\n");
      expect(shellWrites("ranlib @loop", dir)).toEqual([]);
      fs.mkdirSync(path.join(dir, "adir"));
      expect(shellWrites("ranlib @adir gen/lib.a", dir)).toEqual([]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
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
