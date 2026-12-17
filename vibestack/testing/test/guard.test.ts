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

describe("shellWrites storybook", () => {
  it("counts the output directory a Storybook build writes", () => {
    expect(shellWrites("storybook build -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("storybook build --output-dir test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("storybook build --output-dir=.spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("storybook build -ogen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("storybook build -o=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("storybook build --output-dir gen/sub", "/repo")).toEqual(["/repo/gen/sub"]);
    expect(shellWrites("storybook build", "/repo")).toEqual(["/repo/storybook-static"]);
    expect(shellWrites("cd gen && storybook build", "/repo")).toEqual(["/repo/gen/storybook-static"]);
    expect(shellWrites("cd test/traces && storybook build", "/repo")).toEqual(["/repo/test/traces/storybook-static"]);
    expect(shellWrites("cd gen && storybook build -o .", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec storybook build -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx storybook build -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("yarn storybook build --output-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx storybook build -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("storybook build -o gen -o dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("storybook build -o dist -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("storybook build -- -o gen", "/repo")).toEqual(["/repo/storybook-static"]);
    expect(shellWrites("storybook build -- --help", "/repo")).toEqual(["/repo/storybook-static"]);
    expect(shellWrites("storybook build --help", "/repo")).toEqual([]);
    expect(shellWrites("storybook build -h", "/repo")).toEqual([]);
    expect(shellWrites("storybook build --version", "/repo")).toEqual([]);
    expect(shellWrites("storybook build -V", "/repo")).toEqual([]);
    expect(shellWrites("storybook build -o gen --help", "/repo")).toEqual([]);
    expect(shellWrites("storybook build -c gen", "/repo")).toEqual(["/repo/storybook-static"]);
    expect(shellWrites("storybook build --config-dir gen -o dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("storybook build --docs -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("storybook build --quiet --output-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("storybook build --stats-json gen", "/repo")).toEqual(["/repo/storybook-static", "/repo/gen"]);
    expect(shellWrites("storybook build -o dist --stats-json=test/traces", "/repo")).toEqual(["/repo/dist", "/repo/test/traces"]);
    expect(shellWrites("storybook build --stats-json", "/repo")).toEqual(["/repo/storybook-static"]);
    expect(shellWrites("storybook build --stats-json gen --stats-json dist", "/repo")).toEqual(["/repo/storybook-static", "/repo/dist"]);
    expect(shellWrites("storybook build -o /tmp/out", "/repo")).toEqual(["/tmp/out"]);
    expect(shellWrites("storybook build -o ../gen", "/repo")).toEqual(["/gen"]);
    expect(shellWrites("storybook build -o ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("storybook build --output-dir=", "/repo")).toEqual(["/repo/storybook-static"]);
    expect(shellWrites("storybook build -o", "/repo")).toEqual(["/repo/storybook-static"]);
    expect(shellWrites("storybook build --output-dir", "/repo")).toEqual(["/repo/storybook-static"]);
    expect(shellWrites("storybook build -o \"gen dir\"", "/repo")).toEqual(["/repo/gen dir"]);
    expect(shellWrites("storybook build -o dist > gen/log", "/repo")).toEqual(["/repo/gen/log", "/repo/dist"]);
    expect(shellWrites("storybook dev -o gen", "/repo")).toEqual([]);
    expect(shellWrites("storybook dev", "/repo")).toEqual([]);
    expect(shellWrites("storybook init -o gen", "/repo")).toEqual([]);
    expect(shellWrites("storybook", "/repo")).toEqual([]);
    expect(shellWrites("storybook buildx -o gen", "/repo")).toEqual([]);
    expect(shellWrites("storybookx build -o gen", "/repo")).toEqual([]);
    expect(shellWrites("echo storybook build -o gen", "/repo")).toEqual([]);
    expect(shellWrites("storybook build --output-dir=-gen", "/repo")).toEqual(["/repo/-gen"]);
    expect(shellWrites("storybook build --test -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("storybook build --preview-only -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("storybook build --stats-json gen --help", "/repo")).toEqual([]);
  });
});
