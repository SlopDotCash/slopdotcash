import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

describe("shellWrites yq", () => {
  it("counts yq -i operands as writes", () => {
    expect(shellWrites("yq -i '.a = 1' gen/f.yaml", "/repo")).toEqual(["/repo/gen/f.yaml"]);
    expect(shellWrites("yq --inplace '.a = 1' gen/f.yaml", "/repo")).toEqual(["/repo/gen/f.yaml"]);
    expect(shellWrites("yq eval -i '.a = 1' gen/f.yaml", "/repo")).toEqual(["/repo/gen/f.yaml"]);
    expect(shellWrites("yq e -iP '.a = 1' gen/f.yaml", "/repo")).toEqual(["/repo/gen/f.yaml"]);
    expect(shellWrites("yq -i -o json '.a = 1' gen/f.yaml", "/repo")).toEqual(["/repo/gen/f.yaml"]);
    expect(shellWrites("yq -i --indent 2 '.a = 1' gen/a.yaml gen/b.yaml", "/repo")).toEqual(["/repo/gen/a.yaml", "/repo/gen/b.yaml"]);
    expect(shellWrites("yq -i --arg x y '.a = $x' gen/f.yaml", "/repo")).toEqual(["/repo/gen/f.yaml"]);
    expect(shellWrites("yq -i --from-file expr.yq gen/f.yaml", "/repo")).toEqual(["/repo/gen/f.yaml"]);
    expect(shellWrites("yq -i -- '.a = 1' gen/f.yaml", "/repo")).toEqual(["/repo/gen/f.yaml"]);
    expect(shellWrites("yq -i -ojson '.a = 1' gen/f.yaml", "/repo")).toEqual(["/repo/gen/f.yaml"]);
  });

  it("does not count yq without -i, stdin, or --help", () => {
    expect(shellWrites("yq '.a = 1' gen/f.yaml", "/repo")).toEqual([]);
    expect(shellWrites("yq eval '.a = 1' gen/f.yaml", "/repo")).toEqual([]);
    expect(shellWrites("yq -i '.a = 1' -", "/repo")).toEqual([]);
    expect(shellWrites("yq --help", "/repo")).toEqual([]);
  });
});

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
