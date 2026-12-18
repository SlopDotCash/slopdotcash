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


describe("shellWrites bison", () => {
  it("counts the files a bison run writes", () => {
    expect(shellWrites("bison -o gen/parse.tab.c parse.y", "/repo")).toEqual(["/repo/gen/parse.tab.c"]);
    expect(shellWrites("bison --output=gen/parse.c parse.y", "/repo")).toEqual(["/repo/gen/parse.c"]);
    expect(shellWrites("bison parse.y", "/repo")).toEqual(["/repo/parse.tab.c"]);
    expect(shellWrites("bison gen/parse.y", "/repo")).toEqual(["/repo/gen/parse.tab.c"]);
    expect(shellWrites("bison parse.ypp", "/repo")).toEqual(["/repo/parse.tab.cpp"]);
    expect(shellWrites("bison -d parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/parse.tab.h"]);
    expect(shellWrites("bison -dv parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/parse.tab.h", "/repo/parse.output"]);
    expect(shellWrites("bison --header=gen/parse.h -o gen/parse.c parse.y", "/repo")).toEqual(["/repo/gen/parse.c", "/repo/gen/parse.h"]);
    expect(shellWrites("bison --header -o gen/parse.c parse.y", "/repo")).toEqual(["/repo/gen/parse.c", "/repo/gen/parse.h"]);
    expect(shellWrites("bison -Hgen/parse.h parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/gen/parse.h"]);
    expect(shellWrites("bison --defines=gen/parse.h parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/gen/parse.h"]);
    expect(shellWrites("bison -v parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/parse.output"]);
    expect(shellWrites("bison -r all parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/parse.output"]);
    expect(shellWrites("bison --report=state,itemset --report-file=test/traces/parse.output parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/test/traces/parse.output"]);
    expect(shellWrites("bison -g parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/parse.gv"]);
    expect(shellWrites("bison --graph=gen/parse.gv parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/gen/parse.gv"]);
    expect(shellWrites("bison -x parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/parse.xml"]);
    expect(shellWrites("bison --xml=gen/parse.xml --html=gen/parse.html parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/gen/parse.xml", "/repo/gen/parse.html"]);
    expect(shellWrites("bison -b gen/parse parse.y", "/repo")).toEqual(["/repo/gen/parse.tab.c"]);
    expect(shellWrites("bison --file-prefix=gen/parse -dv parse.y", "/repo")).toEqual(["/repo/gen/parse.tab.c", "/repo/gen/parse.tab.h", "/repo/gen/parse.output"]);
    expect(shellWrites("bison -y parse.y", "/repo")).toEqual(["/repo/y.tab.c"]);
    expect(shellWrites("bison -ydv parse.y", "/repo")).toEqual(["/repo/y.tab.c", "/repo/y.tab.h", "/repo/y.output"]);
    expect(shellWrites("bison -o first.c -o gen/parse.c parse.y", "/repo")).toEqual(["/repo/gen/parse.c"]);
    expect(shellWrites("bison -Dapi.value.type=union -L c -o gen/parse.c parse.y", "/repo")).toEqual(["/repo/gen/parse.c"]);
    expect(shellWrites("bison --define=api.token.prefix={TOK_} parse.y", "/repo")).toEqual(["/repo/parse.tab.c"]);
    expect(shellWrites("bison -o /abs/gen/parse.c parse.y", "/repo")).toEqual(["/abs/gen/parse.c"]);
    expect(shellWrites("npx bison -o gen/parse.c parse.y", "/repo")).toEqual(["/repo/gen/parse.c"]);
    expect(shellWrites("pnpm exec bison -d parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/parse.tab.h"]);
    expect(shellWrites("/usr/bin/bison -o gen/parse.c parse.y", "/repo")).toEqual(["/repo/gen/parse.c"]);
    expect(shellWrites("cd gen && bison parse.y", "/repo")).toEqual(["/repo/gen/parse.tab.c"]);
    expect(shellWrites("cd gen && bison ../parse.y", "/repo")).toEqual(["/repo/parse.tab.c"]);
    expect(shellWrites("bison -- -o.y", "/repo")).toEqual(["/repo/-o.tab.c"]);
    expect(shellWrites("bison -r none -v parse.y", "/repo")).toEqual(["/repo/parse.tab.c", "/repo/parse.output"]);
    expect(shellWrites("bison -v -r none parse.y", "/repo")).toEqual(["/repo/parse.tab.c"]);
    expect(shellWrites("bison --report-file=gen/parse.output parse.y", "/repo")).toEqual(["/repo/parse.tab.c"]);
    expect(shellWrites("bison -o /dev/null parse.y", "/repo")).toEqual([]);
    });

    it("does not count a bison run that generates nothing", () => {
    expect(shellWrites("bison --help parse.y", "/repo")).toEqual([]);
    expect(shellWrites("bison --version", "/repo")).toEqual([]);
    expect(shellWrites("bison -h parse.y", "/repo")).toEqual([]);
    expect(shellWrites("bison", "/repo")).toEqual([]);
    expect(shellWrites("bison -o gen/parse.c", "/repo")).toEqual([]);
    expect(shellWrites("bison parse.y extra.y", "/repo")).toEqual([]);
    expect(shellWrites("bison --bogus parse.y", "/repo")).toEqual([]);
    expect(shellWrites("bison -Z parse.y", "/repo")).toEqual([]);
    expect(shellWrites("bison -o", "/repo")).toEqual([]);
    expect(shellWrites("bison --output", "/repo")).toEqual([]);
    expect(shellWrites("bison -r bogus parse.y", "/repo")).toEqual([]);
    expect(shellWrites("bison '' parse.y", "/repo")).toEqual([]);
    expect(shellWrites("echo bison -o gen/parse.c parse.y", "/repo")).toEqual([]);
  });
});
