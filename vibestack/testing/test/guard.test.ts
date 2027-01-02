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

describe("shellWrites search, index or navigation tools", () => {
  it("counts the file a search, index or navigation tool writes", () => {
    expect(shellWrites("ctags -f gen/tags -R src", "/repo")).toEqual(["/repo/gen/tags"]);
    expect(shellWrites("etags -o gen/TAGS src/main.c", "/repo")).toEqual(["/repo/gen/TAGS"]);
    expect(shellWrites("cscope -b -f gen/cscope.out", "/repo")).toEqual(["/repo/gen/cscope.out"]);
    expect(shellWrites("gtags gen/gtags-db", "/repo")).toEqual(["/repo/gen/gtags-db"]);
    expect(shellWrites("zoekt-index -index gen/index repo", "/repo")).toEqual(["/repo/gen/index"]);
    expect(shellWrites("cindex -index gen/index repo", "/repo")).toEqual(["/repo/gen/index"]);
    expect(shellWrites("updatedb -o gen/plocate.db -U /", "/repo")).toEqual(["/repo/gen/plocate.db"]);
    expect(shellWrites("fzf --history=gen/fzf-history", "/repo")).toEqual(["/repo/gen/fzf-history"]);
    expect(shellWrites("tree -o gen/tree.txt src", "/repo")).toEqual(["/repo/gen/tree.txt"]);
    expect(shellWrites("ncdu -o gen/scan.json /home", "/repo")).toEqual(["/repo/gen/scan.json"]);
    expect(shellWrites("recollindex -c gen/recoll", "/repo")).toEqual(["/repo/gen/recoll"]);
    expect(shellWrites("xapian-compact gen/db1 gen/merged-db", "/repo")).toEqual(["/repo/gen/merged-db"]);
    expect(shellWrites("meilisearch --db-path=gen/meili-data", "/repo")).toEqual(["/repo/gen/meili-data"]);
    expect(shellWrites("typesense-server --data-dir=gen/typesense-data --api-key=xyz", "/repo")).toEqual(["/repo/gen/typesense-data"]);
    expect(shellWrites("stork build --input config.toml --output gen/search.st", "/repo")).toEqual(["/repo/gen/search.st"]);
    expect(shellWrites("info --output=gen/coreutils.txt coreutils", "/repo")).toEqual(["/repo/gen/coreutils.txt"]);
    expect(shellWrites("buku --export gen/bookmarks.html", "/repo")).toEqual(["/repo/gen/bookmarks.html"]);
    expect(shellWrites("sudo updatedb -o gen/plocate.db", "/repo")).toEqual(["/repo/gen/plocate.db"]);
    expect(shellWrites("cd gen && ctags -f tags -R ../src", "/repo")).toEqual(["/repo/gen/tags"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("rg TODO src", "/repo")).toEqual([]);
    expect(shellWrites("grep -r TODO src", "/repo")).toEqual([]);
    expect(shellWrites("ctags -R src", "/repo")).toEqual([]);
    expect(shellWrites("locate config.yaml", "/repo")).toEqual([]);
    expect(shellWrites("ncdu -f gen/scan.json", "/repo")).toEqual([]);
    expect(shellWrites("fzf", "/repo")).toEqual([]);
    expect(shellWrites("buku -a https://example.com", "/repo")).toEqual([]);
  });
});
