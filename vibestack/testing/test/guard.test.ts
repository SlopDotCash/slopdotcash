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

describe("shellWrites webpack", () => {
  it("counts the explicit output directory and bundle file a webpack run writes", () => {
    expect(shellWrites("webpack src/index.js --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("webpack src/index.js --output-path=gen --output-filename bundle.js", "/repo")).toEqual(["/repo/gen", "/repo/gen/bundle.js"]);
    expect(shellWrites("webpack build --output-path spec --output-filename=lock.json", "/repo")).toEqual(["/repo/spec", "/repo/spec/lock.json"]);
    expect(shellWrites("webpack watch -o test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("webpack -ogen src/index.js", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("webpack -wo gen src/index.js", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx webpack --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec webpack --output-path gen --output-filename [name].js", "/repo")).toEqual(["/repo/gen", "/repo/gen/[name].js"]);
    expect(shellWrites("cd sub && webpack --output-path ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("webpack --output-path dist --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("webpack --output-filename /repo/gen/bundle.js", "/repo")).toEqual(["/repo/gen/bundle.js"]);
  });

  it("does not count a webpack run with no explicit output location", () => {
    expect(shellWrites("webpack src/index.js", "/repo")).toEqual([]);
    expect(shellWrites("webpack --output-filename bundle.js", "/repo")).toEqual([]);
    expect(shellWrites("webpack --config gen/webpack.config.js", "/repo")).toEqual([]);
    expect(shellWrites("webpack --output-public-path /gen/ --mode production", "/repo")).toEqual([]);
    expect(shellWrites("webpack info --output json", "/repo")).toEqual([]);
    expect(shellWrites("webpack --help", "/repo")).toEqual([]);
    expect(shellWrites("webpack src/index.js -- --output-path gen", "/repo")).toEqual([]);
    expect(shellWrites("webpack --output-path", "/repo")).toEqual([]);
  });
});
