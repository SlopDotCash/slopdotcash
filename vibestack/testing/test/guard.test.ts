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

describe("shellWrites jest", () => {
  it("counts the explicit output a jest run writes", () => {
    expect(shellWrites("jest --json --outputFile=gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("jest --json --outputFile spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("npx jest --json --output-file=test/traces/results.json", "/repo")).toEqual(["/repo/test/traces/results.json"]);
    expect(shellWrites("pnpm exec jest --coverage --coverageDirectory=gen/coverage", "/repo")).toEqual(["/repo/gen/coverage"]);
    expect(shellWrites("jest --collect-coverage --coverage-directory test/traces/coverage", "/repo")).toEqual(["/repo/test/traces/coverage"]);
    expect(shellWrites("jest --cacheDirectory=.spec-cache/jest", "/repo")).toEqual(["/repo/.spec-cache/jest"]);
    expect(shellWrites("jest --cache-directory=gen/cache --cache", "/repo")).toEqual(["/repo/gen/cache"]);
    expect(shellWrites("cd sub && jest --json --outputFile=../gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("jest --outputFile=gen/results.json --json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("jest --json --outputFile=gen/first.json --outputFile=gen/a.json", "/repo")).toEqual(["/repo/gen/a.json"]);
    expect(shellWrites("jest --json --outputFile=gen/a.json --coverage --coverageDirectory=gen/cov --cacheDirectory=gen/cache", "/repo")).toEqual(["/repo/gen/a.json", "/repo/gen/cov", "/repo/gen/cache"]);
    expect(shellWrites("jest -t foo --json --outputFile=gen/a.json", "/repo")).toEqual(["/repo/gen/a.json"]);
    expect(shellWrites("jest --config gen/jest.config.js --json --outputFile=gen/a.json", "/repo")).toEqual(["/repo/gen/a.json"]);
    expect(shellWrites("yarn jest --json --outputFile=gen/a.json", "/repo")).toEqual(["/repo/gen/a.json"]);
    expect(shellWrites("jest --no-coverage --coverage --coverageDirectory=gen/cov", "/repo")).toEqual(["/repo/gen/cov"]);
    expect(shellWrites("jest -o --json --outputFile=gen/a.json", "/repo")).toEqual(["/repo/gen/a.json"]);
  });

  it("does not count a jest run with no explicit output switched on", () => {
    expect(shellWrites("jest", "/repo")).toEqual([]);
    expect(shellWrites("jest --outputFile=gen/a.json", "/repo")).toEqual([]);
    expect(shellWrites("jest --json", "/repo")).toEqual([]);
    expect(shellWrites("jest --coverageDirectory=gen/cov", "/repo")).toEqual([]);
    expect(shellWrites("jest --coverage=false --coverageDirectory=gen/cov", "/repo")).toEqual([]);
    expect(shellWrites("jest --collectCoverage=false --coverageDirectory=gen/cov", "/repo")).toEqual([]);
    expect(shellWrites("jest --coverage --no-coverage --coverageDirectory=gen/cov", "/repo")).toEqual([]);
    expect(shellWrites("jest --json=false --outputFile=gen/a.json", "/repo")).toEqual([]);
    expect(shellWrites("jest --json --no-json --outputFile=gen/a.json", "/repo")).toEqual([]);
    expect(shellWrites("jest --no-cache --cacheDirectory=gen/cache", "/repo")).toEqual([]);
    expect(shellWrites("jest --cache=false --cacheDirectory=gen/cache", "/repo")).toEqual([]);
    expect(shellWrites("jest --clearCache --cacheDirectory=gen/cache", "/repo")).toEqual([]);
    expect(shellWrites("jest --showConfig --json --outputFile=gen/a.json", "/repo")).toEqual([]);
    expect(shellWrites("jest --listTests --json --outputFile=gen/a.json", "/repo")).toEqual([]);
    expect(shellWrites("jest --help --json --outputFile=gen/a.json", "/repo")).toEqual([]);
    expect(shellWrites("jest --version --json --outputFile=gen/a.json", "/repo")).toEqual([]);
    expect(shellWrites("jest -- --json --outputFile=gen/a.json", "/repo")).toEqual([]);
    expect(shellWrites("jest --json --outputFile", "/repo")).toEqual([]);
    expect(shellWrites("jest --testNamePattern=--outputFile --json", "/repo")).toEqual([]);
  });
});
