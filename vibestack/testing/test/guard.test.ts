import { describe, expect, it } from "vitest";
import { decide, shellDeletes, shellWrites } from "../../guard.ts";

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

describe("placement commands", () => {
  it("counts the destination of cp, mv, install, ln and rsync as a write", () => {
    expect(shellWrites("cp notes.txt gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/notes.txt"]);
    expect(shellWrites("mv notes.txt spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json/notes.txt"]);
    expect(shellWrites("install -m 644 notes.txt gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/notes.txt"]);
    expect(shellWrites("ln -sf notes.txt gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/notes.txt"]);
    expect(shellWrites("rsync -a notes.txt test/traces/run.json", "/repo")).toEqual(["/repo/test/traces/run.json", "/repo/test/traces/run.json/notes.txt"]);
  });

  it("counts each source's name inside a directory destination", () => {
    expect(shellWrites("cp lock.json spec/", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("cp -t gen a.txt b.txt", "/repo")).toEqual(["/repo/gen/a.txt", "/repo/gen/b.txt"]);
    expect(shellWrites("cp --target-directory=gen notes.txt", "/repo")).toEqual(["/repo/gen/notes.txt"]);
    expect(shellWrites("cp --targ=gen notes.txt", "/repo")).toEqual(["/repo/gen/notes.txt"]);
    expect(shellWrites("ln -t gen notes.txt", "/repo")).toEqual(["/repo/gen/notes.txt"]);
    expect(shellWrites("rsync -a src/ gen/", "/repo")).toEqual(["/repo/gen/src"]);
    expect(shellWrites("mv -T notes.txt gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
  });

  it("counts install -d directories and a lone ln target's link name", () => {
    expect(shellWrites("install -d -m 755 gen/sub", "/repo")).toEqual(["/repo/gen/sub"]);
    expect(shellWrites("ln gen/f.ts", "/repo")).toEqual(["/repo/f.ts"]);
    expect(shellWrites("ln -s /elsewhere/gen/f.ts", "/repo")).toEqual(["/repo/f.ts"]);
  });

  it("counts the sources mv removes, and what rsync --delete and --remove-source-files remove", () => {
    expect(shellDeletes("mv test/foo.test.ts /tmp/x", "/repo")).toEqual(["/repo/test/foo.test.ts"]);
    expect(shellDeletes("mv -t gen test/foo.test.ts", "/repo")).toEqual(["/repo/test/foo.test.ts"]);
    expect(shellDeletes("rsync --delete src/ test/", "/repo")).toEqual(["/repo/test"]);
    expect(shellDeletes("rsync --remove-source-files test/foo.test.ts /tmp/x/", "/repo")).toEqual(["/repo/test/foo.test.ts"]);
    expect(shellDeletes("cp test/foo.test.ts out.txt", "/repo")).toEqual([]);
  });

  it("skips option values, counts backups and rsync's own files, and reads operands after --", () => {
    expect(shellWrites("install --mode=644 -o root notes.txt gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/notes.txt"]);
    expect(shellWrites("rsync -e ssh --exclude gen notes.txt out.txt", "/repo")).toEqual(["/repo/out.txt", "/repo/out.txt/notes.txt"]);
    expect(shellWrites("cp -b -S .bak notes.txt gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/notes.txt", "/repo/gen/f.ts.bak", "/repo/gen/f.ts/notes.txt.bak"]);
    expect(shellWrites("rsync --log-file=gen/rsync.log notes.txt out.txt", "/repo")).toEqual(["/repo/out.txt", "/repo/out.txt/notes.txt", "/repo/gen/rsync.log"]);
    expect(shellWrites("cp -- -weird gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/-weird"]);
  });

  it("counts nothing for a dry run, a listing, a remote destination or --help", () => {
    expect(shellWrites("rsync --dry-run notes.txt gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("rsync -n notes.txt gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("rsync --list-only notes.txt gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("rsync notes.txt host:gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("rsync host:notes.txt gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/notes.txt"]);
    expect(shellWrites("cp --help", "/repo")).toEqual([]);
    expect(shellWrites("rsync notes.txt", "/repo")).toEqual([]);
    expect(shellWrites("cp notes.txt", "/repo")).toEqual([]);
  });
});
