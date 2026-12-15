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

  it("counts the file fallocate sizes as a write", () => {
    expect(shellWrites("fallocate -l 1K gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate --length 1K gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate --length=1K gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate -l1K gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate -vl 1K gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate -o 0 -l 1K gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate --offset=0 --len 1K gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate -d gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate --dig-holes gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate -n -l 1K gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate -p -o 0 -l 1K gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("sudo fallocate -l 1K gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd gen && fallocate -l 1K f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("fallocate -l 1K -- -weird", "/repo")).toEqual(["/repo/-weird"]);
    expect(shellWrites("fallocate gen/f", "/repo")).toEqual([]);
    expect(shellWrites("fallocate -o 0 gen/f", "/repo")).toEqual([]);
    expect(shellWrites("fallocate --help gen/f", "/repo")).toEqual([]);
    expect(shellWrites("fallocate -V gen/f", "/repo")).toEqual([]);
    expect(shellWrites("fallocate -l 1K gen/a gen/b", "/repo")).toEqual([]);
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
