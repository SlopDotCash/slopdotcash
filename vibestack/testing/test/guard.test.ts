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

describe("shellWrites jsdoc", () => {
  it("counts the path JSDoc writes", () => {
    expect(shellWrites("jsdoc src -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src -d test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("jsdoc src --destination .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("jsdoc src --destination=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc -d gen src", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src -d=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src -dgen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec jsdoc src -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx jsdoc src -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("yarn jsdoc src -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx jsdoc src --destination gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && jsdoc src", "/repo")).toEqual(["/repo/gen/out"]);
    expect(shellWrites("cd test/traces && jsdoc src -d api", "/repo")).toEqual(["/repo/test/traces/api"]);
    expect(shellWrites("jsdoc src -d gen -d dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("jsdoc src -d dist --destination gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src --destination gen --destination dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("jsdoc src", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("jsdoc src -r", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("jsdoc -r -p src", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("jsdoc src -- -d gen", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("jsdoc src -d gen -- --help", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc --help", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc src -d gen --help", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc src -h", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc --version", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc src -d gen -v", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc src -X", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc src -d gen --explain", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc -T", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc -T --match tag", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc src -c gen/conf.json -d dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("jsdoc src -c conf.json", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc src --configure=conf.json", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc src -t gen/template -d dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("jsdoc src --template=templates/haruki -d console", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc src -d console", "/repo")).toEqual(["/repo/console"]);
    expect(shellWrites("jsdoc src -a private -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src --access all -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src -e utf8 -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src --encoding=utf8 -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src -q foo=bar -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src -u gen/tutorials -d dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("jsdoc src --tutorials gen/tutorials -d dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("jsdoc src -R gen/README.md -d dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("jsdoc src --readme gen/README.md -d dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("jsdoc src -P gen/package.json -d dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("jsdoc src --verbose --debug --pedantic -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src -d /tmp/gen", "/repo")).toEqual(["/tmp/gen"]);
    expect(shellWrites("jsdoc src -d ../gen", "/repo")).toEqual(["/gen"]);
    expect(shellWrites("jsdoc src -d ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src -d 'my gen'", "/repo")).toEqual(["/repo/my gen"]);
    expect(shellWrites("jsdoc src --destination=", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("jsdoc src -d", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("jsdoc", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc -r", "/repo")).toEqual([]);
    expect(shellWrites("jsdocs src -d gen", "/repo")).toEqual([]);
    expect(shellWrites("echo jsdoc src -d gen", "/repo")).toEqual([]);
    expect(shellWrites("jsdoc src --destinationx gen", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("jsdoc src -D gen", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("jsdoc src -d gen > build.log", "/repo")).toEqual(["/repo/build.log", "/repo/gen"]);
    expect(shellWrites("jsdoc src -d gen && echo x > test/traces/f", "/repo")).toEqual(["/repo/gen", "/repo/test/traces/f"]);
    expect(shellWrites("jsdoc src -rd gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src -rdgen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("jsdoc src -pr -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("./node_modules/.bin/jsdoc src -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd .spec-cache && jsdoc src", "/repo")).toEqual(["/repo/.spec-cache/out"]);
  });
});
