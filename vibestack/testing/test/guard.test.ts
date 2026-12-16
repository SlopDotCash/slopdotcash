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

describe("shellWrites graphviz", () => {
  it("counts Graphviz outfile writes", () => {
    expect(shellWrites("dot -Tsvg -o gen/out.svg in.dot", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("dot -T svg -o spec/lock.json in.dot", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("neato -Tpng -ogen/out.png in.dot", "/repo")).toEqual(["/repo/gen/out.png"]);
    expect(shellWrites("circo -Tsvg -o gen/a.svg -Tpng -o gen/a.png in.dot", "/repo")).toEqual(["/repo/gen/a.svg", "/repo/gen/a.png"]);
    expect(shellWrites("cd gen && dot -Tsvg -o out.svg in.dot", "/repo")).toEqual(["/repo/gen/out.svg"]);
  });
  it("counts Graphviz -O derived writes", () => {
    expect(shellWrites("dot -Tsvg -O a.dot b.dot", "/repo")).toEqual(["/repo/a.dot.svg", "/repo/b.dot.svg"]);
    expect(shellWrites("dot -O in.dot", "/repo")).toEqual(["/repo/in.dot.dot"]);
    expect(shellWrites("dot -Tpng:cairo -O in.dot", "/repo")).toEqual(["/repo/in.dot.png"]);
    expect(shellWrites("dot -Tsvg -O -o ignored.svg in.dot", "/repo")).toEqual(["/repo/in.dot.svg"]);
  });
  it("counts nothing for Graphviz stdout and non-output options", () => {
    expect(shellWrites("dot -Tsvg in.dot", "/repo")).toEqual([]);
    expect(shellWrites("dot -Glabel=-ogen/x -Tsvg in.dot", "/repo")).toEqual([]);
    expect(shellWrites("dot -Kneato -lgen/lib -Tsvg in.dot", "/repo")).toEqual([]);
    expect(shellWrites("fdp -LO in.dot", "/repo")).toEqual([]);
    expect(shellWrites("dot -V -o gen/out.svg", "/repo")).toEqual([]);
    expect(shellWrites("dot -- -o", "/repo")).toEqual([]);
    expect(shellWrites("dot -Tsvg -O -", "/repo")).toEqual([]);
  });
});
