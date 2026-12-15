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

describe("shellWrites rsync", () => {
  it("counts a local destination file as a write", () => {
    expect(shellWrites("rsync notes.txt gen/copy.txt", "/repo")).toEqual([
      "/repo/gen/copy.txt",
    ]);
  });

  it("skips option values before the destination", () => {
    expect(
      shellWrites("rsync -a --exclude '*.log' -e ssh src gen/", "/repo"),
    ).toEqual(["/repo/gen/src"]);
  });

  it("lands a source in a destination directory", () => {
    expect(shellWrites("rsync notes.txt spec/", "/repo")).toEqual([
      "/repo/spec/notes.txt",
    ]);
  });

  it("keeps the whole source path with -R", () => {
    expect(
      shellWrites("rsync -R src/deep/notes.txt gen", "/repo"),
    ).toEqual(["/repo/gen/src/deep/notes.txt"]);
  });

  it("does not count a --files-from lock as a source", () => {
    expect(
      shellWrites("rsync --files-from=spec/lock src/ gen/", "/repo"),
    ).toEqual(["/repo/gen"]);
  });

  it("writes nothing for a dry run, a lone operand or a remote destination", () => {
    expect(shellWrites("rsync --dry-run src/ gen/", "/repo")).toEqual([]);
    expect(shellWrites("rsync -an src/ gen/", "/repo")).toEqual([]);
    expect(shellWrites("rsync --list-only src/ gen/", "/repo")).toEqual([]);
    expect(shellWrites("rsync gen/", "/repo")).toEqual([]);
    expect(shellWrites("rsync src/ host:gen/", "/repo")).toEqual([]);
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
