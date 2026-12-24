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
    expect(shellWrites("cp draft.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/draft.ts"]);
    expect(shellWrites("mv draft.json spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json/draft.json", "/repo/draft.json"]);
    expect(shellWrites("cp a.ts b.ts gen/", "/repo")).toEqual(["/repo/gen/a.ts", "/repo/gen/b.ts"]);
    expect(shellWrites("cp -r src gen/", "/repo")).toEqual(["/repo/gen/src"]);
    expect(shellWrites("cp -t gen a.ts b.ts", "/repo")).toEqual(["/repo/gen/a.ts", "/repo/gen/b.ts"]);
    expect(shellWrites("mv --target-directory=gen a.ts", "/repo")).toEqual(["/repo/gen/a.ts", "/repo/a.ts"]);
    expect(shellWrites("cp --target=gen a.ts", "/repo")).toEqual(["/repo/gen/a.ts"]);
    expect(shellWrites("cp --targ gen a.ts", "/repo")).toEqual(["/repo/gen/a.ts"]);
    expect(shellWrites("cp --suf .bak a.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/a.ts"]);
    expect(shellWrites("cp -t gen --no-target-directory a.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/a.ts"]);
    expect(shellWrites("cp -t gen -T draft.ts protected/f.ts", "/repo")).toEqual(["/repo/protected/f.ts", "/repo/protected/f.ts/draft.ts"]);
    expect(shellWrites("cp -T -t gen draft.ts", "/repo")).toEqual(["/repo/gen/draft.ts"]);
    expect(shellWrites("cp -- -draft.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/-draft.ts"]);
    expect(shellWrites("cd gen && cp ../draft.ts f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/draft.ts"]);
    expect(shellWrites("cp --sparse a.ts lemmascript.json", "/repo")).toEqual(["/repo/lemmascript.json", "/repo/lemmascript.json/a.ts"]);
    expect(shellWrites("cp --sparse always a.ts lemmascript.json", "/repo")).toEqual(["/repo/lemmascript.json/always", "/repo/lemmascript.json/a.ts"]);
    expect(shellWrites("cp --spa always a.ts lemmascript.json", "/repo")).toEqual(["/repo/lemmascript.json/always", "/repo/lemmascript.json/a.ts"]);
    expect(shellWrites("cp --sparse=always a.ts lemmascript.json", "/repo")).toEqual(["/repo/lemmascript.json", "/repo/lemmascript.json/a.ts"]);
    expect(shellWrites("cp --parents a/b.ts gen/", "/repo")).toEqual(["/repo/gen/a/b.ts"]);
    expect(shellWrites("cp --parents -t gen a/b.ts", "/repo")).toEqual(["/repo/gen/a/b.ts"]);
    expect(shellWrites("cp --par a/b.ts gen/", "/repo")).toEqual(["/repo/gen/a/b.ts"]);
    expect(shellWrites("cp --parents /x/a/b.ts gen/", "/repo")).toEqual(["/repo/gen/x/a/b.ts"]);
    expect(shellWrites("cp a/b.ts gen/", "/repo")).toEqual(["/repo/gen/b.ts"]);
    expect(shellWrites("cp lock.json spec", "/repo")).toEqual(["/repo/spec", "/repo/spec/lock.json"]);
    expect(shellWrites("mv draft.ts gen", "/repo")).toEqual(["/repo/gen", "/repo/gen/draft.ts", "/repo/draft.ts"]);
    expect(shellWrites("mv gen/f.ts elsewhere", "/repo")).toEqual(["/repo/elsewhere", "/repo/elsewhere/f.ts", "/repo/gen/f.ts"]);
    expect(shellWrites("mv a.ts b.ts gen/", "/repo")).toEqual(["/repo/gen/a.ts", "/repo/gen/b.ts", "/repo/a.ts", "/repo/b.ts"]);
    expect(shellWrites("cp gen/f.ts elsewhere", "/repo")).toEqual(["/repo/elsewhere", "/repo/elsewhere/f.ts"]);
  });

  it("counts the backup a cp or mv writes beside its destination", () => {
    expect(shellWrites("cp --backup -S .bak a.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/a.ts", "/repo/gen/f.ts.bak", "/repo/gen/f.ts.~1~", "/repo/gen/f.ts/a.ts.bak", "/repo/gen/f.ts/a.ts.~1~"]);
    expect(shellWrites("cp -b a.ts b.ts gen/", "/repo")).toEqual(["/repo/gen/a.ts", "/repo/gen/b.ts", "/repo/gen/a.ts~", "/repo/gen/a.ts.~1~", "/repo/gen/b.ts~", "/repo/gen/b.ts.~1~"]);
    expect(shellWrites("mv --backup=simple --suffix=.bak a.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/a.ts", "/repo/gen/f.ts.bak", "/repo/gen/f.ts/a.ts.bak", "/repo/a.ts"]);
    expect(shellWrites("cp --backup=numbered a.ts gen/", "/repo")).toEqual(["/repo/gen/a.ts", "/repo/gen/a.ts.~1~"]);
    expect(shellWrites("cp --backup=none -S .bak a.ts gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts", "/repo/gen/f.ts/a.ts"]);
    expect(shellWrites("cp -t gen --backup a.ts", "/repo")).toEqual(["/repo/gen/a.ts", "/repo/gen/a.ts~", "/repo/gen/a.ts.~1~"]);
  });

  it("counts the next free numbered backup, not always .~1~", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-backup-"));
    try {
      fs.mkdirSync(path.join(root, "gen"));
      fs.writeFileSync(path.join(root, "gen/f.ts"), "old");
      fs.writeFileSync(path.join(root, "gen/f.ts.~1~"), "first backup");
      expect(shellWrites("cp --backup=numbered a.ts gen/f.ts", root)).toContain(path.join(root, "gen/f.ts.~2~"));
      expect(shellWrites("cp --backup=numbered a.ts gen/f.ts", root)).not.toContain(path.join(root, "gen/f.ts.~1~"));
      fs.writeFileSync(path.join(root, "gen/f.ts.~2~"), "second backup");
      expect(shellWrites("cp --backup=existing a.ts gen/f.ts", root)).toContain(path.join(root, "gen/f.ts.~3~"));
      fs.rmSync(path.join(root, "gen/f.ts.~1~"));
      expect(shellWrites("cp --backup=numbered a.ts gen/f.ts", root)).toContain(path.join(root, "gen/f.ts.~3~"));
      expect(shellWrites("cp --backup=numbered a.ts gen/f.ts", root)).not.toContain(path.join(root, "gen/f.ts.~1~"));
      expect(shellWrites("cp --backup=existing a.ts gen/f.ts", root)).toContain(path.join(root, "gen/f.ts.~3~"));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("counts the SIMPLE_BACKUP_SUFFIX backup GNU cp writes without -S", () => {
    expect(shellWrites("SIMPLE_BACKUP_SUFFIX=.bak cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.bak");
    expect(shellWrites("env SIMPLE_BACKUP_SUFFIX=.bak cp --backup=simple a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.bak");
    for (const command of [
      "env -u FOO SIMPLE_BACKUP_SUFFIX=.json cp -b a.ts spec/lock",
      "env --unset FOO SIMPLE_BACKUP_SUFFIX=.json cp -b a.ts spec/lock",
      "env -C /tmp SIMPLE_BACKUP_SUFFIX=.json cp -b a.ts spec/lock",
      "sudo -u root SIMPLE_BACKUP_SUFFIX=.json cp -b a.ts spec/lock",
    ]) {
      expect(shellWrites(command, "/repo"), command).toContain("/repo/spec/lock.json");
      expect(shellWrites(command, "/repo"), command).not.toContain("/repo/spec/lock~");
    }
    expect(shellWrites("export SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.bak");
    expect(shellWrites("SIMPLE_BACKUP_SUFFIX=.bak cp -b -S .old a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.old");
    expect(shellWrites("SIMPLE_BACKUP_SUFFIX=.bak cp -b -S .old a.ts gen/f.ts", "/repo")).not.toContain("/repo/gen/f.ts.bak");
    for (const command of [
      "export SIMPLE_BACKUP_SUFFIX=.bak; unset SIMPLE_BACKUP_SUFFIX; cp -b a.ts gen/f.ts",
      "export SIMPLE_BACKUP_SUFFIX=.bak; export -n SIMPLE_BACKUP_SUFFIX; cp -b a.ts gen/f.ts",
      "export SIMPLE_BACKUP_SUFFIX=.bak; SIMPLE_BACKUP_SUFFIX=.old; unset SIMPLE_BACKUP_SUFFIX; cp -b a.ts gen/f.ts",
    ]) {
      expect(shellWrites(command, "/repo"), command).toContain("/repo/gen/f.ts~");
      expect(shellWrites(command, "/repo"), command).not.toContain("/repo/gen/f.ts.bak");
    }
    expect(shellWrites("export SIMPLE_BACKUP_SUFFIX=.bak; SIMPLE_BACKUP_SUFFIX=.old; cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.old");
    const inherited = process.env.SIMPLE_BACKUP_SUFFIX;
    process.env.SIMPLE_BACKUP_SUFFIX = ".orig";
    try {
      for (const command of [
        "SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts",
        "declare SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts",
        "local SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts",
        "typeset SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts",
      ]) {
        expect(shellWrites(command, "/repo"), command).toContain("/repo/gen/f.ts.bak");
        expect(shellWrites(command, "/repo"), command).not.toContain("/repo/gen/f.ts.orig");
      }
      expect(shellWrites("cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.orig");
      expect(shellWrites("env -u SIMPLE_BACKUP_SUFFIX cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts~");
      expect(shellWrites("env -u SIMPLE_BACKUP_SUFFIX cp -b a.ts gen/f.ts", "/repo")).not.toContain("/repo/gen/f.ts.orig");
    } finally {
      if (inherited === undefined) delete process.env.SIMPLE_BACKUP_SUFFIX;
      else process.env.SIMPLE_BACKUP_SUFFIX = inherited;
    }
    expect(shellWrites("SIMPLE_BACKUP_SUFFIX=.bak; export SIMPLE_BACKUP_SUFFIX; cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.bak");
    expect(shellWrites("SIMPLE_BACKUP_SUFFIX=.bak; export SIMPLE_BACKUP_SUFFIX; cp -b a.ts gen/f.ts", "/repo")).not.toContain("/repo/gen/f.ts~");
    expect(shellWrites("export -n SIMPLE_BACKUP_SUFFIX=.bak; export SIMPLE_BACKUP_SUFFIX; cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.bak");
    expect(shellWrites("export -n SIMPLE_BACKUP_SUFFIX=.bak; export SIMPLE_BACKUP_SUFFIX; cp -b a.ts gen/f.ts", "/repo")).not.toContain("/repo/gen/f.ts~");
    expect(shellWrites("export -n SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts~");
    for (const command of [
      "declare SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts",
      "local SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts",
      "typeset SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts",
      "declare -x SIMPLE_BACKUP_SUFFIX=.bak; declare +x SIMPLE_BACKUP_SUFFIX; cp -b a.ts gen/f.ts",
    ]) {
      expect(shellWrites(command, "/repo"), command).toContain("/repo/gen/f.ts~");
      expect(shellWrites(command, "/repo"), command).not.toContain("/repo/gen/f.ts.bak");
    }
    for (const command of [
      "declare -x SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts",
      "SIMPLE_BACKUP_SUFFIX=.bak; declare -x SIMPLE_BACKUP_SUFFIX; cp -b a.ts gen/f.ts",
      "export SIMPLE_BACKUP_SUFFIX=.bak; declare SIMPLE_BACKUP_SUFFIX=.old; cp -b a.ts gen/f.ts",
    ]) {
      const suffix = command.includes(".old") ? ".old" : ".bak";
      expect(shellWrites(command, "/repo"), command).toContain(`/repo/gen/f.ts${suffix}`);
      expect(shellWrites(command, "/repo"), command).not.toContain("/repo/gen/f.ts~");
    }
  });

  it("keeps a suffix exported in a subshell inside it, and counts both paths cp --exchange swaps", () => {
    const inherited = process.env.SIMPLE_BACKUP_SUFFIX;
    delete process.env.SIMPLE_BACKUP_SUFFIX;
    try {
    expect(shellWrites("(export SIMPLE_BACKUP_SUFFIX=.bak; cp -b a b); cp -b c d", "/repo")).toContain("/repo/b.bak");
    expect(shellWrites("(export SIMPLE_BACKUP_SUFFIX=.bak; cp -b a b); cp -b c d", "/repo")).toContain("/repo/d~");
    expect(shellWrites("(export SIMPLE_BACKUP_SUFFIX=.bak; cp -b a b); cp -b c d", "/repo")).not.toContain("/repo/d.bak");
    expect(shellWrites("export SIMPLE_BACKUP_SUFFIX=.bak; (unset SIMPLE_BACKUP_SUFFIX; cp -b a b); cp -b c d", "/repo")).toContain("/repo/b~");
    expect(shellWrites("export SIMPLE_BACKUP_SUFFIX=.bak; (unset SIMPLE_BACKUP_SUFFIX; cp -b a b); cp -b c d", "/repo")).toContain("/repo/d.bak");
    // set -a (allexport) exports a plain assignment, so GNU cp writes that suffix; set +a stops it,
    // and a subshell's allexport stays inside it.
    expect(shellWrites("set -a; SIMPLE_BACKUP_SUFFIX=.json; cp -b src.txt dest.txt", "/repo")).toContain("/repo/dest.txt.json");
    expect(shellWrites("set -o allexport; SIMPLE_BACKUP_SUFFIX=.json; cp -b src.txt dest.txt", "/repo")).toContain("/repo/dest.txt.json");
    expect(shellWrites("set -a; set +a; SIMPLE_BACKUP_SUFFIX=.json; cp -b src.txt dest.txt", "/repo")).toContain("/repo/dest.txt~");
    expect(shellWrites("set -a; set +o allexport; SIMPLE_BACKUP_SUFFIX=.json; cp -b src.txt dest.txt", "/repo")).not.toContain("/repo/dest.txt.json");
    expect(shellWrites("(set -a; SIMPLE_BACKUP_SUFFIX=.json; cp -b a b); SIMPLE_BACKUP_SUFFIX=.old; cp -b c d", "/repo")).toContain("/repo/b.json");
    expect(shellWrites("(set -a; SIMPLE_BACKUP_SUFFIX=.json; cp -b a b); SIMPLE_BACKUP_SUFFIX=.old; cp -b c d", "/repo")).toContain("/repo/d~");
    expect(shellWrites("cp --exchange a b", "/repo")).toEqual(["/repo/a", "/repo/b"]);
    expect(shellWrites("cp --exchange spec/lock.json gen/lock.json", "/repo")).toContain("/repo/spec/lock.json");
    } finally {
      if (inherited === undefined) delete process.env.SIMPLE_BACKUP_SUFFIX;
      else process.env.SIMPLE_BACKUP_SUFFIX = inherited;
    }
  });

  it("keeps a suffix exported in one command line out of the next", () => {
    const inherited = process.env.SIMPLE_BACKUP_SUFFIX;
    delete process.env.SIMPLE_BACKUP_SUFFIX;
    try {
      expect(shellWrites("export SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.bak");
      expect(shellWrites("cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts~");
      expect(shellWrites("cp -b a.ts gen/f.ts", "/repo")).not.toContain("/repo/gen/f.ts.bak");
      process.env.SIMPLE_BACKUP_SUFFIX = ".orig";
      expect(shellWrites("export SIMPLE_BACKUP_SUFFIX=.bak; cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.bak");
      expect(shellWrites("cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts.orig");
      expect(shellWrites("env -u SIMPLE_BACKUP_SUFFIX cp -b a.ts gen/f.ts", "/repo")).toContain("/repo/gen/f.ts~");
      expect(shellWrites("env -u SIMPLE_BACKUP_SUFFIX cp -b a.ts gen/f.ts", "/repo")).not.toContain("/repo/gen/f.ts.orig");
    } finally {
      if (inherited === undefined) delete process.env.SIMPLE_BACKUP_SUFFIX;
      else process.env.SIMPLE_BACKUP_SUFFIX = inherited;
    }
  });

  it("counts every file a recursive copy or moved directory writes", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-recursive-"));
    try {
      fs.mkdirSync(path.join(root, "draft/sub"), { recursive: true });
      fs.mkdirSync(path.join(root, "spec"));
      fs.writeFileSync(path.join(root, "draft/lock.json"), "x");
      fs.writeFileSync(path.join(root, "draft/sub/a.ts"), "y");
      for (const command of ["cp -r draft/. spec/", "cp -RT draft spec", "cp -a draft/. spec", "mv -T draft spec"]) {
        expect(shellWrites(command, root)).toContain(path.join(root, "spec/lock.json"));
        expect(shellWrites(command, root)).toContain(path.join(root, "spec/sub/a.ts"));
      }
      expect(shellWrites("cp -r draft spec/", root)).toContain(path.join(root, "spec/draft/lock.json"));
      expect(shellWrites("cp --recursive -t spec draft", root)).toContain(path.join(root, "spec/draft/sub/a.ts"));
      expect(shellWrites("cp -rt spec draft/.", root)).toContain(path.join(root, "spec/lock.json"));
      for (const command of ["mv draft elsewhere", "mv -t elsewhere draft"]) {
        expect(shellWrites(command, root), command).toContain(path.join(root, "draft/lock.json"));
        expect(shellWrites(command, root), command).toContain(path.join(root, "draft/sub/a.ts"));
      }
      fs.mkdirSync(path.join(root, "big"), { recursive: true });
      fs.mkdirSync(path.join(root, ".git"), { recursive: true });
      for (let i = 0; i < 5001; i++) fs.writeFileSync(path.join(root, "big", `f${i}.ts`), "x");
      fs.writeFileSync(path.join(root, "big/lock.json"), "x");
      const writes = shellWrites("cp -r big/. spec/", root);
      expect(writes.length).toBeGreaterThan(5001);
      expect(writes).toContain(path.join(root, "spec/lock.json"));
      expect(decide({ tool: "Bash", command: "cp -r big/. spec/", cwd: root }).kind).toBe("deny");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("counts the files under a symlinked directory only when cp dereferences it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-dereference-"));
    try {
      fs.mkdirSync(path.join(root, "draft"), { recursive: true });
      fs.mkdirSync(path.join(root, "elsewhere"), { recursive: true });
      fs.mkdirSync(path.join(root, "spec"));
      fs.writeFileSync(path.join(root, "elsewhere/lock.json"), "x");
      fs.symlinkSync(path.join(root, "elsewhere"), path.join(root, "draft/link"), "dir");
      const nested = path.join(root, "spec/draft/link/lock.json");
      expect(shellWrites("cp -rL draft spec/", root)).toContain(nested);
      expect(shellWrites("cp --recursive --dereference draft spec/", root)).toContain(nested);
      expect(shellWrites("cp -r draft spec/", root)).not.toContain(nested);
      expect(shellWrites("cp -rH draft spec/", root)).not.toContain(nested);
      expect(shellWrites("cp -rL -P draft spec/", root)).not.toContain(nested);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("counts nothing for a copy with no destination, and leaves other verbs alone", () => {
    expect(shellWrites("cp draft.ts", "/repo")).toEqual([]);
    expect(shellWrites("mv", "/repo")).toEqual([]);
    expect(shellWrites("echo cp draft.ts gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("cp draft.ts docs/f.ts > notes.txt", "/repo")).toEqual(["/repo/notes.txt", "/repo/docs/f.ts", "/repo/docs/f.ts/draft.ts"]);
  });
});
