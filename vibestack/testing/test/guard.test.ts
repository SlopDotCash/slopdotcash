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

describe("shellWrites nuxt", () => {
  it("counts the .output, .nuxt and .nuxt/analyze directories a Nuxt build, generate, prepare or analyze writes", () => {
    expect(shellWrites("nuxt build gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build test/traces", "/repo")).toEqual(["/repo/test/traces/.output"]);
    expect(shellWrites("nuxt build .spec-cache", "/repo")).toEqual(["/repo/.spec-cache/.output"]);
    expect(shellWrites("nuxt build", "/repo")).toEqual(["/repo/.output"]);
    expect(shellWrites("cd gen && nuxt build", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("cd sub && nuxt build ../gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build ./gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build /abs/gen", "/repo")).toEqual(["/abs/gen/.output"]);
    expect(shellWrites("nuxt --cwd gen build", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build --cwd gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build apps/web --cwd gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt --cwd=gen build", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build --cwd=gen apps/web", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxi build gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("pnpm exec nuxt build gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("npx nuxi build gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("yarn nuxt generate gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt generate test/traces", "/repo")).toEqual(["/repo/test/traces/.output"]);
    expect(shellWrites("nuxt prepare gen", "/repo")).toEqual(["/repo/gen/.nuxt"]);
    expect(shellWrites("nuxt prepare", "/repo")).toEqual(["/repo/.nuxt"]);
    expect(shellWrites("nuxt --cwd test/traces prepare", "/repo")).toEqual(["/repo/test/traces/.nuxt"]);
    expect(shellWrites("nuxt analyze gen", "/repo")).toEqual(["/repo/gen/.nuxt/analyze"]);
    expect(shellWrites("nuxt analyze --name gen", "/repo")).toEqual(["/repo/.nuxt/analyze"]);
    expect(shellWrites("nuxt build --preset gen", "/repo")).toEqual(["/repo/.output"]);
    expect(shellWrites("nuxt build --preset=gen apps/web", "/repo")).toEqual(["/repo/apps/web/.output"]);
    expect(shellWrites("nuxt build --envName gen --dotenv gen/.env apps/web", "/repo")).toEqual(["/repo/apps/web/.output"]);
    expect(shellWrites("nuxt build -e gen apps/web", "/repo")).toEqual(["/repo/apps/web/.output"]);
    expect(shellWrites("nuxt build -egen apps/web", "/repo")).toEqual(["/repo/apps/web/.output"]);
    expect(shellWrites("nuxt build --prerender gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build gen extra", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build -- gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build \"\"", "/repo")).toEqual(["/repo/.output"]);
    expect(shellWrites("nuxt --logLevel verbose build gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build --logLevel=verbose gen", "/repo")).toEqual(["/repo/gen/.output"]);
    expect(shellWrites("nuxt build --cwd gen --cwd test/traces", "/repo")).toEqual(["/repo/test/traces/.output"]);
    expect(shellWrites("nuxt generate --cwd=.spec-cache", "/repo")).toEqual(["/repo/.spec-cache/.output"]);
    expect(shellWrites("bunx nuxt prepare gen", "/repo")).toEqual(["/repo/gen/.nuxt"]);
    expect(shellWrites("nuxt analyze --no-serve gen", "/repo")).toEqual(["/repo/gen/.nuxt/analyze"]);
    expect(shellWrites("nuxt build --cwd", "/repo")).toEqual(["/repo/.output"]);
    expect(shellWrites("nuxt build --cwd= gen", "/repo")).toEqual(["/repo/gen/.output"]);
  });

  it("does not count other Nuxt commands, the removed init, or help and version runs", () => {
    expect(shellWrites("nuxt", "/repo")).toEqual([]);
    expect(shellWrites("nuxt dev gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt preview gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt start gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt cleanup gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt info gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt init gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt module add gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt add page gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt typecheck gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt build-module gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt build gen --help", "/repo")).toEqual([]);
    expect(shellWrites("nuxt --help build gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt build --version", "/repo")).toEqual([]);
    expect(shellWrites("nuxt -v", "/repo")).toEqual([]);
    expect(shellWrites("nuxt -h", "/repo")).toEqual([]);
    expect(shellWrites("nuxt -- build gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt complete zsh", "/repo")).toEqual([]);
    expect(shellWrites("nuxt upgrade gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt devtools enable gen", "/repo")).toEqual([]);
    expect(shellWrites("nuxt test gen", "/repo")).toEqual([]);
  });
});
