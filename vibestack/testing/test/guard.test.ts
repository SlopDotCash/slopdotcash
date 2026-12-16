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

describe("shellWrites mkdocs", () => {
  it("counts the directory an MkDocs run writes", () => {
    expect(shellWrites("mkdocs build --site-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs build --site-dir=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("mkdocs build -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs build -dgen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs build -d=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs build -sd gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs gh-deploy -d .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("mkdocs gh-deploy --remote-branch gh-pages --site-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs gh-deploy -m deploy -b gh-pages -r origin -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs build --config-file mkdocs.yml -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs build -f mkdocs.yml -t material -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs build -d gen -d test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("mkdocs build -d /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("cd sub && mkdocs build -d gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("mkdocs build -d ../gen", "/repo")).toEqual(["/gen"]);
    expect(shellWrites("mkdocs -v build -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs --color build --clean --strict -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs build --dirty --no-directory-urls -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs new gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mkdocs new test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("mkdocs -q new gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count MkDocs runs that write no counted directory", () => {
    expect(shellWrites("mkdocs", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs build", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs gh-deploy", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs -d gen", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs serve", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs serve -a 127.0.0.1:8000 -w docs", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs get-deps -f mkdocs.yml", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs build --config-file mkdocs.yml", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs build --theme material", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs gh-deploy --remote-branch gh-pages --message deploy", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs build --site-dir", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs build --site-dir=", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs build --help -d gen", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs --help build", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs --version", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs -V", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs new --help", "/repo")).toEqual([]);
    expect(shellWrites("mkdocs build -- -d gen", "/repo")).toEqual([]);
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
