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

describe("formatter writes", () => {
  it("counts prettier and eslint in-place files as shell writes", () => {
    expect(shellWrites("prettier --write gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("prettier -w spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("prettier --write --config cfg.mjs --parser typescript gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("eslint --fix gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("eslint --fix -c cfg.mjs gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("eslint --fix --rule no-console gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("cd sub && prettier --write ../gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
  });
  it("counts eslint output and suppressions files as shell writes", () => {
    expect(shellWrites("eslint -o gen/report.txt src/f.ts", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("eslint --output-file=gen/report.txt src/f.ts", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("eslint --suppress-all src/f.ts", "/repo")).toEqual(["/repo/eslint-suppressions.json"]);
    expect(shellWrites("eslint --prune-suppressions --suppressions-location gen/s.json src/f.ts", "/repo")).toEqual(["/repo/gen/s.json"]);
  });
  it("counts no writes for read-only formatter runs", () => {
    expect(shellWrites("prettier gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("prettier --check gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("prettier --write=false gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("eslint gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("eslint --fix-dry-run gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("eslint --fix --stdin --stdin-filename gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("eslint --print-config gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("prettier --find-config-path gen/f.ts", "/repo")).toEqual([]);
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
