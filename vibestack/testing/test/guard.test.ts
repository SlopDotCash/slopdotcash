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

describe("shellWrites lessc", () => {
  it("counts the lessc destination as a write", () => {
    expect(shellWrites("lessc src/input.less gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("lessc src/input.less spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("npx lessc src/input.less test/traces/output.css", "/repo")).toEqual(["/repo/test/traces/output.css"]);
    expect(shellWrites("pnpm exec lessc --compress src/input.less gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("yarn lessc -x src/input.less gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("cd gen && lessc ../input.less output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("lessc - gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("lessc --include-path=gen src/input.less gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("lessc --global-var=@colour=red src/input.less gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
  });

  it("counts lessc source-map writes", () => {
    expect(shellWrites("lessc --source-map src/input.less gen/output.css", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map"]);
    expect(shellWrites("lessc --source-map=gen/output.css.map src/input.less gen/output.css", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map"]);
    expect(shellWrites("lessc --source-map=spec/lock.json src/input.less", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("lessc --source-map-inline src/input.less gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("lessc --source-map-url=gen/output.css.map src/input.less gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
  });

  it("does not count lessc runs that only print or check", () => {
    expect(shellWrites("lessc src/input.less", "/repo")).toEqual([]);
    expect(shellWrites("lessc -", "/repo")).toEqual([]);
    expect(shellWrites("lessc src/input.less -", "/repo")).toEqual([]);
    expect(shellWrites("lessc --help src/input.less gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("lessc -h src/input.less gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("lessc --version src/input.less gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("lessc -v src/input.less gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("lessc --lint src/input.less gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("lessc -l src/input.less gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("lessc --depends src/input.less gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("lessc -M src/input.less gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("lessc --source-map src/input.less", "/repo")).toEqual([]);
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
