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

describe("shellWrites madge", () => {
  it("counts the graph image a madge run writes", () => {
    expect(shellWrites("madge --image gen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("madge --image=spec/lock.json src", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("madge --circular --image test/traces/graph.svg src", "/repo")).toEqual(["/repo/test/traces/graph.svg"]);
    expect(shellWrites("pnpm exec madge --image gen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("npx madge --extensions ts,tsx --image=test/traces/graph.svg src", "/repo")).toEqual(["/repo/test/traces/graph.svg"]);
    expect(shellWrites("cd apps/app && madge --image ../../gen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("madge --image old.svg --image gen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("madge --exclude '^(foo|bar)\\.js$' --image gen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("madge --depends wheels.js --image gen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("madge --image /repo/gen/graph.svg src", "/elsewhere")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("madge -i gen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("madge -igen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("madge -ci gen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("pnpm exec madge -i gen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
    expect(shellWrites("madge -x '^foo' -b . -i gen/graph.svg src", "/repo")).toEqual(["/repo/gen/graph.svg"]);
  });
  it("does not count madge runs that write no graph image", () => {
    expect(shellWrites("madge --circular src", "/repo")).toEqual([]);
    expect(shellWrites("madge --help --image gen/graph.svg", "/repo")).toEqual([]);
    expect(shellWrites("madge -h --image gen/graph.svg", "/repo")).toEqual([]);
    expect(shellWrites("madge --version --image gen/graph.svg", "/repo")).toEqual([]);
    expect(shellWrites("madge --dot src", "/repo")).toEqual([]);
    expect(shellWrites("madge --json src", "/repo")).toEqual([]);
    expect(shellWrites("madge -- --image gen/graph.svg", "/repo")).toEqual([]);
    expect(shellWrites("madge --image", "/repo")).toEqual([]);
    expect(shellWrites("madge --image --circular src", "/repo")).toEqual([]);
    expect(shellWrites("madge --exclude=--image src", "/repo")).toEqual([]);
    expect(shellWrites("madge --image= src", "/repo")).toEqual([]);
    expect(shellWrites("madge -xi src", "/repo")).toEqual([]);
    expect(shellWrites("madge -h -i gen/graph.svg", "/repo")).toEqual([]);
    expect(shellWrites("madge -V -i gen/graph.svg", "/repo")).toEqual([]);
    expect(shellWrites("madge --IMAGE gen/graph.svg src", "/repo")).toEqual([]);
  });
});
