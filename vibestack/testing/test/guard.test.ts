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

describe("shellWrites swig", () => {
  it("counts the wrapper, output directory and dependency file a swig run writes", () => {
    expect(shellWrites("swig -python -o gen/example_wrap.c example.i", "/repo")).toEqual(["/repo/gen/example_wrap.c"]);
    expect(shellWrites("swig -c++ -python -outdir test/traces -o gen/example_wrap.cpp example.i", "/repo")).toEqual(["/repo/gen/example_wrap.cpp", "/repo/test/traces"]);
    expect(shellWrites("swig -python -outdir gen example.i", "/repo")).toEqual(["/repo/example_wrap.c", "/repo/gen"]);
    expect(shellWrites("swig -python example.i", "/repo")).toEqual(["/repo/example_wrap.c"]);
    expect(shellWrites("swig -c++ -python example.i", "/repo")).toEqual(["/repo/example_wrap.cxx"]);
    expect(shellWrites("swig -python -MD -o gen/example_wrap.c example.i", "/repo")).toEqual(["/repo/gen/example_wrap.c", "/repo/gen/example_wrap.d"]);
    expect(shellWrites("swig -python -external-runtime gen/swigrun.h", "/repo")).toEqual(["/repo/gen/swigrun.h"]);
    expect(shellWrites("npx swig -python -o gen/example_wrap.c example.i", "/repo")).toEqual(["/repo/gen/example_wrap.c"]);
  });

  it("does not count a swig run that writes nothing", () => {
    expect(shellWrites("swig -o gen/example_wrap.c example.i", "/repo")).toEqual([]);
    expect(shellWrites("swig -python -E -o gen/example_wrap.c example.i", "/repo")).toEqual([]);
    expect(shellWrites("swig -version", "/repo")).toEqual([]);
    expect(shellWrites("echo swig -python -o gen/example_wrap.c example.i", "/repo")).toEqual([]);
  });
});
