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

describe("shellWrites mesh-conversion", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("meshlabserver -i model.ply -o gen/model.obj", "/repo")).toEqual(["/repo/gen/model.obj"]);
    expect(shellWrites("meshlabserver -i model.stl -o gen/model.ply -s filter.mlx", "/repo")).toEqual(["/repo/gen/model.ply"]);
    expect(shellWrites("admesh --write-ascii-stl=gen/model.stl model.stl", "/repo")).toEqual(["/repo/gen/model.stl"]);
    expect(shellWrites("admesh --write-binary-stl gen/model.stl model.stl", "/repo")).toEqual(["/repo/gen/model.stl"]);
    expect(shellWrites("admesh --write-off=gen/model.off model.stl", "/repo")).toEqual(["/repo/gen/model.off"]);
    expect(shellWrites("cd gen && meshlabserver -i ../model.ply -o model.obj", "/repo")).toEqual(["/repo/gen/model.obj"]);
    expect(shellWrites("sudo admesh --write-ascii-stl=gen/model.stl model.stl", "/repo")).toEqual(["/repo/gen/model.stl"]);
    expect(shellWrites("meshlabserver --help", "/repo")).toEqual([]);
    expect(shellWrites("admesh model.stl", "/repo")).toEqual([]);
    expect(shellWrites("meshlabserver -i model.ply -o -", "/repo")).toEqual([]);
    expect(shellWrites("admesh --write-ascii-stl=/dev/null model.stl", "/repo")).toEqual([]);
    expect(shellWrites("meshlabserver -i model.ply -o https://example.com/model.obj", "/repo")).toEqual([]);
    expect(shellWrites("admesh --write-binary-stl $OUT model.stl", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
