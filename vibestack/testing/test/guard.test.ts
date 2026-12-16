import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

describe("shellWrites stylus", () => { it("counts the files a Stylus run writes", () => { expect(shellWrites("stylus input.styl", "/repo")).toEqual(["/repo/input.css"]); expect(shellWrites("stylus --out spec --ext .json input.styl", "/repo")).toEqual(["/repo/spec/input.json"]); expect(shellWrites("npx stylus input.styl", "/repo")).toEqual(["/repo/input.css"]); expect(shellWrites("pnpm exec stylus input.styl", "/repo")).toEqual(["/repo/input.css"]); expect(shellWrites("yarn stylus input.styl", "/repo")).toEqual(["/repo/input.css"]); expect(shellWrites("stylus -o gen/output.css input.styl", "/repo")).toEqual(["/repo/gen/output.css"]); expect(shellWrites("stylus -o gen/output.css a.styl b.styl", "/repo")).toEqual(["/repo/gen/a.css", "/repo/gen/b.css"]); expect(shellWrites("stylus css", "/repo")).toEqual(["/repo/css"]); expect(shellWrites("stylus -o gen css", "/repo")).toEqual(["/repo/gen"]); expect(shellWrites("stylus -m input.styl", "/repo")).toEqual(["/repo/input.css", "/repo/input.css.map"]); expect(shellWrites("stylus --sourcemap-inline input.styl", "/repo")).toEqual(["/repo/input.css"]); expect(shellWrites("stylus --css input.css", "/repo")).toEqual(["/repo/input.styl"]); expect(shellWrites("stylus --css input.css output.styl", "/repo")).toEqual(["/repo/output.styl"]); expect(shellWrites("cd gen && stylus input.styl", "/repo")).toEqual(["/repo/gen/input.css"]); expect(shellWrites("stylus -w", "/repo")).toEqual(["/repo"]); }); it("counts no writes for Stylus forms that write nothing", () => { expect(shellWrites("stylus --print input.styl", "/repo")).toEqual([]); expect(shellWrites("stylus --print -m input.styl", "/repo")).toEqual(["/repo/input.css.map"]); expect(shellWrites("stylus", "/repo")).toEqual([]); expect(shellWrites("stylus --deps input.styl", "/repo")).toEqual([]); expect(shellWrites("stylus -i", "/repo")).toEqual([]); expect(shellWrites("stylus --help", "/repo")).toEqual([]); expect(shellWrites("stylus -V", "/repo")).toEqual([]); expect(shellWrites("stylus help", "/repo")).toEqual([]); expect(shellWrites("stylus input.styl -o", "/repo")).toEqual([]); }); }); describe("shellWrites", () => {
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
