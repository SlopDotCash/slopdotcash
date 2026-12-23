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

describe("shellWrites copy and move destinations", () => {
  it("counts where cp and mv put their files, as it counts a redirect", () => {
    expect(shellWrites("cp draft.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("mv draft.json spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("cp a.ts b.ts gen/", "/repo")).toEqual(["/repo/gen/a.ts", "/repo/gen/b.ts"]);
    expect(shellWrites("cp -r src gen/", "/repo")).toEqual(["/repo/gen/src"]);
    expect(shellWrites("cp -t gen a.ts b.ts", "/repo")).toEqual(["/repo/gen/a.ts", "/repo/gen/b.ts"]);
    expect(shellWrites("mv --target-directory=gen a.ts", "/repo")).toEqual(["/repo/gen/a.ts"]);
    expect(shellWrites("cp --target=gen a.ts", "/repo")).toEqual(["/repo/gen/a.ts"]);
    expect(shellWrites("cp --targ gen a.ts", "/repo")).toEqual(["/repo/gen/a.ts"]);
    expect(shellWrites("cp --suf .bak a.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("cp -t gen --no-target-directory a.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("cp -t gen -T draft.ts protected/f.ts", "/repo")).toEqual(["/repo/protected/f.ts"]);
    expect(shellWrites("cp -T -t gen draft.ts", "/repo")).toEqual(["/repo/gen/draft.ts"]);
    expect(shellWrites("cp -- -draft.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("cd gen && cp ../draft.ts f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    // --sparse=WHEN takes a required value, given as the next word or abbreviated.
    expect(shellWrites("cp --sparse always a.ts lemmascript.json", "/repo")).toEqual(["/repo/lemmascript.json"]);
    expect(shellWrites("cp --spa always a.ts lemmascript.json", "/repo")).toEqual(["/repo/lemmascript.json"]);
    expect(shellWrites("cp --sparse=always a.ts lemmascript.json", "/repo")).toEqual(["/repo/lemmascript.json"]);
    // --parents keeps the source's full path under the destination directory.
    expect(shellWrites("cp --parents a/b.ts gen/", "/repo")).toEqual(["/repo/gen/a/b.ts"]);
    expect(shellWrites("cp --parents -t gen a/b.ts", "/repo")).toEqual(["/repo/gen/a/b.ts"]);
    expect(shellWrites("cp --par a/b.ts gen/", "/repo")).toEqual(["/repo/gen/a/b.ts"]);
    expect(shellWrites("cp --parents /x/a/b.ts gen/", "/repo")).toEqual(["/repo/gen/x/a/b.ts"]);
    expect(shellWrites("cp a/b.ts gen/", "/repo")).toEqual(["/repo/gen/b.ts"]);
  });

  it("counts nothing for a copy with no destination, and leaves other verbs alone", () => {
    expect(shellWrites("cp draft.ts", "/repo")).toEqual([]);
    expect(shellWrites("mv", "/repo")).toEqual([]);
    expect(shellWrites("echo cp draft.ts gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("cp draft.ts docs/f.ts > notes.txt", "/repo")).toEqual(["/repo/notes.txt", "/repo/docs/f.ts"]);
  });
});
