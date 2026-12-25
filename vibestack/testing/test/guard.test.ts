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

describe("count the whole in-place rewriter family as writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("awk -i inplace '{print}' gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("gawk -i inplace '{print}' gen/f gen/g", "/repo")).toEqual(["/repo/gen/f", "/repo/gen/g"]);
    expect(shellWrites("ruby -i -pe 's/a/b/' gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("sponge gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("prettier --write gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("eslint --fix gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("gofmt -w gen/f.go", "/repo")).toEqual(["/repo/gen/f.go"]);
    expect(shellWrites("rustfmt gen/f.rs", "/repo")).toEqual(["/repo/gen/f.rs"]);
    expect(shellWrites("clang-format -i gen/f.cc", "/repo")).toEqual(["/repo/gen/f.cc"]);
    expect(shellWrites("black gen/f.py", "/repo")).toEqual(["/repo/gen/f.py"]);
    expect(shellWrites("ruff check --fix gen/f.py", "/repo")).toEqual(["/repo/gen/f.py"]);
    expect(shellWrites("ruff format gen/f.py", "/repo")).toEqual(["/repo/gen/f.py"]);
    expect(shellWrites("biome format --write gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("shfmt -w gen/f.sh", "/repo")).toEqual(["/repo/gen/f.sh"]);
    expect(shellWrites("prettier --check gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("awk '{print}' gen/f", "/repo")).toEqual([]);
    expect(shellWrites("gofmt gen/f.go", "/repo")).toEqual([]);
    expect(shellWrites("eslint gen/f.ts", "/repo")).toEqual([]);
  });
});
