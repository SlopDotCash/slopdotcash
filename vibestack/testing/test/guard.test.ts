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

describe("shellWrites zola", () => {
  it("counts the directory a Zola run writes", () => {
    expect(shellWrites("zola build --output-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola build --output-dir=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("zola build -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola build -ogen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola build -o=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola build -do gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola build --drafts --force -o .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("zola build --base-url gen -o test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("zola build -u https://example.com/gen -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola --config gen/zola.toml build -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola -c gen/zola.toml build -o test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("zola --root gen build -o test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("zola serve --output-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola serve --interface 0.0.0.0 --port 2000 --output-dir test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("zola serve --debounce 500 --drafts -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola serve -o test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("zola build -o public -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola build -o /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("cd sub && zola build -o gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("cd sub && zola build -o ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola init gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zola init test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("zola init --force gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count Zola runs that write no named directory", () => {
    expect(shellWrites("zola", "/repo")).toEqual([]);
    expect(shellWrites("zola build", "/repo")).toEqual([]);
    expect(shellWrites("zola serve", "/repo")).toEqual([]);
    expect(shellWrites("zola check --skip-external-links --drafts", "/repo")).toEqual([]);
    expect(shellWrites("zola -o gen", "/repo")).toEqual([]);
    expect(shellWrites("zola build --base-url gen", "/repo")).toEqual([]);
    expect(shellWrites("zola build -u gen", "/repo")).toEqual([]);
    expect(shellWrites("zola --config gen/zola.toml build", "/repo")).toEqual([]);
    expect(shellWrites("zola --root gen build", "/repo")).toEqual([]);
    expect(shellWrites("zola serve --interface gen --port 2000 --debounce 500", "/repo")).toEqual([]);
    expect(shellWrites("zola build --output-dir", "/repo")).toEqual([]);
    expect(shellWrites("zola build --output-dir=", "/repo")).toEqual([]);
    expect(shellWrites("zola build --help -o gen", "/repo")).toEqual([]);
    expect(shellWrites("zola --help build -o gen", "/repo")).toEqual([]);
    expect(shellWrites("zola --version", "/repo")).toEqual([]);
    expect(shellWrites("zola -V", "/repo")).toEqual([]);
    expect(shellWrites("zola help build", "/repo")).toEqual([]);
    expect(shellWrites("zola init --help gen", "/repo")).toEqual([]);
    expect(shellWrites("zola build -- -o gen", "/repo")).toEqual([]);
  });
});
