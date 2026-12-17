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

describe("shellWrites drizzle-kit", () => {
  it("counts the --out folder a generate or pull run writes", () => {
    expect(shellWrites("drizzle-kit generate --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("drizzle-kit generate --out=gen/migrations", "/repo")).toEqual(["/repo/gen/migrations"]);
    expect(shellWrites("drizzle-kit pull --out test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("npx drizzle-kit generate --schema src/schema.ts --dialect postgresql --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec drizzle-kit pull --out=.spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("bunx drizzle-kit generate --out gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd apps/app && drizzle-kit generate --out ../../gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count runs that write no --out folder", () => {
    expect(shellWrites("drizzle-kit generate", "/repo")).toEqual([]);
    expect(shellWrites("drizzle-kit migrate --out gen", "/repo")).toEqual([]);
    expect(shellWrites("drizzle-kit check --out gen", "/repo")).toEqual([]);
    expect(shellWrites("drizzle-kit push --out gen", "/repo")).toEqual([]);
    expect(shellWrites("drizzle-kit studio --out gen", "/repo")).toEqual([]);
    expect(shellWrites("drizzle-kit generate --help --out gen", "/repo")).toEqual([]);
    expect(shellWrites("drizzle-kit --version", "/repo")).toEqual([]);
    expect(shellWrites("drizzle-kit generate -- --out gen", "/repo")).toEqual([]);
    expect(shellWrites("drizzle-kit generate --out", "/repo")).toEqual([]);
    expect(shellWrites("echo generate --out gen", "/repo")).toEqual([]);
  });
});
