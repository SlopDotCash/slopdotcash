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

describe("shellWrites mdbook", () => {
  it("counts the directory an mdBook run writes", () => {
    expect(shellWrites("mdbook build -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook build --dest-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook build --dest-dir=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("mdbook build docs -d .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("mdbook build -dgen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook build -d=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook build -od gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook build --open --dest-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook watch -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook watch docs --dest-dir test/traces --watcher poll", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("mdbook watch --watcher=native -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook serve -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook serve docs -p 8000 -n 127.0.0.1 -d test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("mdbook serve --hostname gen --port 8000 --dest-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook serve --watcher poll --open -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook clean -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook clean --dest-dir=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("mdbook build -d book -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook build --dest-dir /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("cd sub && mdbook build -d gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("cd sub && mdbook build --dest-dir ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec mdbook build -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mdbook serve -ngen -d test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("mdbook build -d gen docs", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count an mdBook run that writes nowhere named", () => {
    expect(shellWrites("mdbook", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build gen", "/repo")).toEqual([]);
    expect(shellWrites("mdbook watch docs", "/repo")).toEqual([]);
    expect(shellWrites("mdbook serve", "/repo")).toEqual([]);
    expect(shellWrites("mdbook clean", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build --open", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build -d", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build --dest-dir=", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build --dest-dir", "/repo")).toEqual([]);
    expect(shellWrites("mdbook serve -n gen -p 8000", "/repo")).toEqual([]);
    expect(shellWrites("mdbook serve --hostname=gen --port=8000", "/repo")).toEqual([]);
    expect(shellWrites("mdbook watch --watcher poll", "/repo")).toEqual([]);
    expect(shellWrites("mdbook test -L gen", "/repo")).toEqual([]);
    expect(shellWrites("mdbook test --library-path gen --chapter gen", "/repo")).toEqual([]);
    expect(shellWrites("mdbook init gen", "/repo")).toEqual([]);
    expect(shellWrites("mdbook init --title gen --ignore git docs", "/repo")).toEqual([]);
    expect(shellWrites("mdbook completions bash", "/repo")).toEqual([]);
    expect(shellWrites("mdbook help build", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build --help -d gen", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build -d gen --help", "/repo")).toEqual([]);
    expect(shellWrites("mdbook --version", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build -d gen --version", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build -- -d gen", "/repo")).toEqual([]);
    expect(shellWrites("mdbook build -h", "/repo")).toEqual([]);
    expect(shellWrites("mdbook -V", "/repo")).toEqual([]);
  });
});
