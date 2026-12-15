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
  it("counts the database a sqlite3 command opens for writing, not a read-only or in-memory one", () => {
    expect(shellWrites("sqlite3 gen/x.db 'create table t (a);'", "/repo")).toEqual(["/repo/gen/x.db"]);
    expect(shellWrites("sqlite3 gen/x.db 'select 1;'", "/repo")).toEqual(["/repo/gen/x.db"]);
    expect(shellWrites("sqlite3 -batch -cmd '.mode list' gen/x.db 'select 1;'", "/repo")).toEqual(["/repo/gen/x.db"]);
    expect(shellWrites("sqlite3 -separator , -init setup.sql gen/x.db 'select 1;'", "/repo")).toEqual(["/repo/gen/x.db"]);
    expect(shellWrites("sqlite3 -lookaside 100 10 -pagecache 100 10 gen/x.db", "/repo")).toEqual(["/repo/gen/x.db"]);
    expect(shellWrites("sqlite3 -- -weird.db 'select 1;'", "/repo")).toEqual(["/repo/-weird.db"]);
    expect(shellWrites("sqlite3 'file:gen/x.db?mode=rwc' 'select 1;'", "/repo")).toEqual(["/repo/gen/x.db"]);
    expect(shellWrites("sqlite3 -readonly gen/x.db 'select 1;'", "/repo")).toEqual([]);
    expect(shellWrites("sqlite3 :memory: 'select 1;'", "/repo")).toEqual([]);
    expect(shellWrites("sqlite3 'file:gen/x.db?mode=ro' 'select 1;'", "/repo")).toEqual([]);
    expect(shellWrites("sqlite3 'file:gen/x.db?immutable=1' 'select 1;'", "/repo")).toEqual([]);
    expect(shellWrites("sqlite3 -version", "/repo")).toEqual([]);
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
