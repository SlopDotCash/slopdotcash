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

describe("shellWrites rollup", () => {
  it("counts the explicit output a rollup run writes", () => {
    expect(shellWrites("rollup src/main.js --file gen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("rollup src/main.js --file=spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("rollup src/main.js -o test/traces/bundle.js", "/repo")).toEqual(["/repo/test/traces/bundle.js"]);
    expect(shellWrites("rollup src/main.js -ogen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("pnpm exec rollup src/main.js --dir gen/chunks", "/repo")).toEqual(["/repo/gen/chunks"]);
    expect(shellWrites("npx rollup -d .spec-cache/chunks src/main.js", "/repo")).toEqual(["/repo/.spec-cache/chunks"]);
    expect(shellWrites("rollup src/main.js --file gen/bundle.js -m", "/repo")).toEqual(["/repo/gen/bundle.js", "/repo/gen/bundle.js.map"]);
    expect(shellWrites("rollup src/main.js -m hidden --file gen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js", "/repo/gen/bundle.js.map"]);
    expect(shellWrites("rollup src/main.js -wo gen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("cd apps/app && rollup src/main.js --file ../../gen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("rollup src/main.js --file build/bundle.js --file gen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("rollup src/main.js --banner=--file=gen/fake.js --name App --file gen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("rollup src/main.js --file -", "/repo")).toEqual(["/repo/-"]);
  });

  it("does not count a rollup run that writes nothing explicit", () => {
    expect(shellWrites("rollup src/main.js", "/repo")).toEqual([]);
    expect(shellWrites("rollup --format cjs src/main.js", "/repo")).toEqual([]);
    expect(shellWrites("rollup src/main.js --file gen/bundle.js -m inline", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("rollup src/main.js --sourcemap --file gen/bundle.js --no-sourcemap", "/repo")).toEqual(["/repo/gen/bundle.js"]);
    expect(shellWrites("rollup -m src/main.js", "/repo")).toEqual([]);
    expect(shellWrites("rollup --config rollup.config.js src/main.js", "/repo")).toEqual([]);
    expect(shellWrites("rollup --banner=--file=gen/bundle.js src/main.js", "/repo")).toEqual([]);
    expect(shellWrites("rollup --help --file gen/bundle.js", "/repo")).toEqual([]);
    expect(shellWrites("rollup -- src/main.js --file gen/bundle.js", "/repo")).toEqual([]);
    expect(shellWrites("rollup src/main.js --file", "/repo")).toEqual([]);
  });
});
