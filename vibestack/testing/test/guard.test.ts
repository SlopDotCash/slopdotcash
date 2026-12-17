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

  describe("shellWrites openapi-typescript", () => {
    it("counts the types file an openapi-typescript run writes", () => {
      expect(shellWrites("openapi-typescript schema.yaml -o gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript schema.yaml --output spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
      expect(shellWrites("openapi-typescript schema.yaml --output=test/traces/schema.d.ts", "/repo")).toEqual(["/repo/test/traces/schema.d.ts"]);
      expect(shellWrites("openapi-typescript schema.yaml -o=gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript schema.yaml -ogen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript schema.yaml -t -o gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript schema.yaml -to gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("npx openapi-typescript schema.yaml -o gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("pnpm exec openapi-typescript schema.yaml --output gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("pnpm dlx openapi-typescript schema.yaml -o gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("cd apps/app && openapi-typescript ../../schema.yaml -o ../../gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript schema.yaml -o build/schema.d.ts -o gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript --redocly redocly.yaml schema.yaml -o gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript --redocly=redocly.yaml schema.yaml -o gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript schema.yaml --check=false -o gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript schema.yaml --check --no-check -o gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript schema.yaml -o /repo/gen/schema.d.ts", "/elsewhere")).toEqual(["/repo/gen/schema.d.ts"]);
      expect(shellWrites("openapi-typescript https://example.com/openapi.yaml -o gen/schema.d.ts", "/repo")).toEqual(["/repo/gen/schema.d.ts"]);
    });

    it("does not count an openapi-typescript run that writes no types file", () => {
      expect(shellWrites("openapi-typescript schema.yaml", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript schema.yaml --check -o gen/schema.d.ts", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript schema.yaml -o gen/schema.d.ts --check", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript schema.yaml --check=true -o gen/schema.d.ts", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript --help -o gen/schema.d.ts", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript --version -o gen/schema.d.ts", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript schema.yaml -- -o gen/schema.d.ts", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript schema.yaml -o", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript schema.yaml -o --immutable", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript schema.yaml --output=", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript --redocly=--output schema.yaml", "/repo")).toEqual([]);
      expect(shellWrites("openapi-typescript --redocly redocly.yaml", "/repo")).toEqual([]);
      expect(shellWrites("echo schema.yaml -o gen/schema.d.ts", "/repo")).toEqual([]);
    });
  });
