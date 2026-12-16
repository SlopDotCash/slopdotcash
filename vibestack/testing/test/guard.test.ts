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

describe("shellWrites babel", () => {
  it("counts the explicit output a babel run writes", () => {
    expect(shellWrites("babel src/index.js --out-file gen/index.js", "/repo")).toEqual(["/repo/gen/index.js"]);
    expect(shellWrites("babel src/index.js --out-file=spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("npx babel src --out-dir=test/traces/out", "/repo")).toEqual(["/repo/test/traces/out"]);
    expect(shellWrites("pnpm exec babel src --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("babel src/index.js -o gen/index.js", "/repo")).toEqual(["/repo/gen/index.js"]);
    expect(shellWrites("babel src/index.js -ogen/index.js", "/repo")).toEqual(["/repo/gen/index.js"]);
    expect(shellWrites("babel src -dgen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("babel src --watch -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("babel src/index.js -wo gen/index.js", "/repo")).toEqual(["/repo/gen/index.js"]);
    expect(shellWrites("cd sub && babel ../src/index.js --out-file ../gen/index.js", "/repo")).toEqual(["/repo/gen/index.js"]);
    expect(shellWrites("babel src/index.js --out-file build/a.js --out-file gen/a.js", "/repo")).toEqual(["/repo/gen/a.js"]);
    expect(shellWrites("babel --config-file babel.config.json src --out-dir gen --out-file-extension .mjs", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("yarn babel src/index.js --out-file gen/index.js", "/repo")).toEqual(["/repo/gen/index.js"]);
    expect(shellWrites("babel -f input.js --out-file gen/index.js", "/repo")).toEqual(["/repo/gen/index.js"]);
      });

      it("does not count a babel run with no explicit output", () => {
    expect(shellWrites("babel src/index.js", "/repo")).toEqual([]);
    expect(shellWrites("babel src --extensions .js,.jsx", "/repo")).toEqual([]);
    expect(shellWrites("babel src --out-file-extension .mjs", "/repo")).toEqual([]);
    expect(shellWrites("babel src/index.js --out-file gen/a.js --out-dir gen", "/repo")).toEqual([]);
    expect(shellWrites("babel --help --out-file gen/a.js", "/repo")).toEqual([]);
    expect(shellWrites("babel --version --out-dir gen", "/repo")).toEqual([]);
    expect(shellWrites("babel -V --out-file gen/a.js", "/repo")).toEqual([]);
    expect(shellWrites("babel src/index.js -- --out-file gen/a.js", "/repo")).toEqual([]);
    expect(shellWrites("babel src/index.js --out-file", "/repo")).toEqual([]);
    expect(shellWrites("babel src -d", "/repo")).toEqual([]);
    expect(shellWrites("babel --filename=--out-file src/index.js", "/repo")).toEqual([]);
    expect(shellWrites("babel --config-file gen/babel.config.json src/index.js", "/repo")).toEqual([]);
  });
});
