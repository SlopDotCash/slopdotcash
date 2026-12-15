import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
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

describe("decide split and csplit writes", () => {
  it("counts split and csplit output prefixes as writes", () => {
    expect(shellWrites("split -l 10 big.log gen/chunk-", "/repo")).toEqual(["/repo/gen/chunk-"]);
    expect(shellWrites("split -dl10 big.log gen/chunk-", "/repo")).toEqual(["/repo/gen/chunk-"]);
    expect(shellWrites("split -b 1M big.log gen/chunk-", "/repo")).toEqual(["/repo/gen/chunk-"]);
    expect(shellWrites("split --separator=/ big.log gen/chunk-", "/repo")).toEqual(["/repo/gen/chunk-"]);
    expect(shellWrites("split -l 10 big.log", "/repo")).toEqual(["/repo/x"]);
    expect(shellWrites("split --filter='cat > gen/chunk-$FILE' big.log", "/repo")).toEqual([]);
    expect(shellWrites("split --filt='cat > gen/chunk-$FILE' big.log", "/repo")).toEqual([]);
    expect(shellWrites("csplit -f gen/piece- big.log 10", "/repo")).toEqual(["/repo/gen/piece-"]);
    expect(shellWrites("csplit -sfgen/piece- big.log 10", "/repo")).toEqual(["/repo/gen/piece-"]);
    expect(shellWrites("csplit --prefix=gen/piece- big.log 10", "/repo")).toEqual(["/repo/gen/piece-"]);
    expect(shellWrites("csplit big.log 10", "/repo")).toEqual(["/repo/xx"]);
    expect(shellWrites("split --help", "/repo")).toEqual([]);
  });

  it("denies split and csplit into generated code, asks for evidence, allows elsewhere", () => {
    const root = mkdtempSync(path.join(tmpdir(), "guard-split-"));
    mkdirSync(path.join(root, ".git"));
    mkdirSync(path.join(root, "apps/app/gen"), { recursive: true });
    writeFileSync(path.join(root, "apps/app/package.json"), "{}");
    mkdirSync(path.join(root, "test/traces"), { recursive: true });
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;
    expect(kind("split -l 10 big.log apps/app/gen/chunk-")).toBe("deny");
    expect(kind("csplit -f apps/app/gen/piece- big.log 10")).toBe("deny");
    expect(kind("cd apps/app/gen && split -l 10 ../../../big.log chunk-")).toBe("deny");
    expect(kind("split -l 10 big.log test/traces/chunk-")).toBe("ask");
    expect(kind("csplit -f test/traces/piece- big.log 10")).toBe("ask");
    expect(kind("cd test/traces && csplit -f piece- ../../big.log 10")).toBe("ask");
    expect(kind("split -l 10 big.log out/chunk-")).toBe("allow");
    expect(kind("csplit -f out/piece- big.log 10")).toBe("allow");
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
