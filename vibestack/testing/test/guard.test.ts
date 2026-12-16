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

describe("shellWrites vitest", () => {
  it("counts the files a vitest run writes", () => {
    expect(shellWrites("vitest run --reporter=json --outputFile=gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("vitest run --reporter json --outputFile spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("pnpm exec vitest run --reporter=junit --outputFile=test/traces/results.xml", "/repo")).toEqual(["/repo/test/traces/results.xml"]);
    expect(shellWrites("npx vitest run --reporter=tap --outputFile.tap=gen/tap.txt", "/repo")).toEqual(["/repo/gen/tap.txt"]);
    expect(shellWrites("vitest run --reporter=json --reporter=junit --outputFile.json=gen/results.json --outputFile.junit=test/traces/results.xml", "/repo")).toEqual(["/repo/gen/results.json", "/repo/test/traces/results.xml"]);
    expect(shellWrites("cd apps/app && vitest run --reporter=json --outputFile=../../gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("vitest run --coverage --coverage.reportsDirectory=gen/coverage", "/repo")).toEqual(["/repo/gen/coverage"]);
    expect(shellWrites("vitest run --coverage.enabled=true --coverage.reportsDirectory=.spec-cache/coverage", "/repo")).toEqual(["/repo/.spec-cache/coverage"]);
    expect(shellWrites("vitest run --outputFile=gen/results.json --reporter=json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("vitest run --reporter=json --outputFile=gen/first.json --outputFile=gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("vitest run -t login --reporter=json --outputFile=gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
  });

  it("does not count output no enabled file reporter writes", () => {
    expect(shellWrites("vitest run", "/repo")).toEqual([]);
    expect(shellWrites("vitest run --outputFile=gen/results.json", "/repo")).toEqual([]);
    expect(shellWrites("vitest run --reporter=default --outputFile=gen/results.json", "/repo")).toEqual([]);
    expect(shellWrites("vitest run --reporter=json --outputFile.junit=test/traces/results.xml", "/repo")).toEqual([]);
    expect(shellWrites("vitest run --coverage.reportsDirectory=gen/coverage", "/repo")).toEqual([]);
    expect(shellWrites("vitest run --coverage=false --coverage.reportsDirectory=gen/coverage", "/repo")).toEqual([]);
    expect(shellWrites("vitest run --coverage.enabled=false --coverage.reportsDirectory=gen/coverage", "/repo")).toEqual([]);
    expect(shellWrites("vitest run --testNamePattern=--outputFile=gen/results.json --reporter=json", "/repo")).toEqual([]);
    expect(shellWrites("vitest --help --reporter=json --outputFile=gen/results.json", "/repo")).toEqual([]);
    expect(shellWrites("vitest run -- --reporter=json --outputFile=gen/results.json", "/repo")).toEqual([]);
    expect(shellWrites("vitest run --reporter=json --outputFile", "/repo")).toEqual([]);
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
