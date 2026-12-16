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

describe("shellWrites postcss", () => {
  it("counts the output file a PostCSS run writes", () => {
    expect(shellWrites("postcss src/input.css -o gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("postcss src/input.css --output=spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("npx postcss src/input.css -o test/traces/output.css", "/repo")).toEqual(["/repo/test/traces/output.css"]);
    expect(shellWrites("pnpm exec postcss --use autoprefixer -o gen/output.css src/input.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("yarn postcss src/input.css -ogen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("postcss -o gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("postcss gen/input.css -o out.css", "/repo")).toEqual(["/repo/out.css"]);
    expect(shellWrites("cd gen && postcss ../input.css -o output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("postcss --config gen src/input.css -o out.css", "/repo")).toEqual(["/repo/out.css"]);
    expect(shellWrites("postcss src/input.sss --parser sugarss -o gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
  });

    it("counts the directory, replaced and sourcemap files a PostCSS run writes", () => {
    expect(shellWrites("postcss src/a.css src/b.css --dir gen", "/repo")).toEqual(["/repo/gen/a.css", "/repo/gen/b.css"]);
    expect(shellWrites("postcss src/a.css -d test/traces", "/repo")).toEqual(["/repo/test/traces/a.css"]);
    expect(shellWrites("postcss src/nested/a.css --base src --dir gen", "/repo")).toEqual(["/repo/gen/nested/a.css"]);
    expect(shellWrites("postcss src/lock.css --dir spec --ext json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("postcss gen/a.css --replace", "/repo")).toEqual(["/repo/gen/a.css"]);
    expect(shellWrites("postcss -r spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("postcss src/input.css -o gen/output.css -m", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map"]);
    expect(shellWrites("postcss src/a.css --dir gen --map", "/repo")).toEqual(["/repo/gen/a.css", "/repo/gen/a.css.map"]);
    expect(shellWrites("postcss -rm gen/a.css", "/repo")).toEqual(["/repo/gen/a.css", "/repo/gen/a.css.map"]);
    expect(shellWrites("postcss src/input.css -o gen/output.css --no-map", "/repo")).toEqual(["/repo/gen/output.css"]);
  });

  it("does not count a PostCSS run that prints or has nothing to write", () => {
    expect(shellWrites("postcss src/input.css", "/repo")).toEqual([]);
    expect(shellWrites("postcss --use autoprefixer src/input.css", "/repo")).toEqual([]);
    expect(shellWrites("postcss src/input.css --help", "/repo")).toEqual([]);
    expect(shellWrites("postcss -h", "/repo")).toEqual([]);
    expect(shellWrites("postcss --version", "/repo")).toEqual([]);
    expect(shellWrites("postcss src/input.css -o", "/repo")).toEqual([]);
    expect(shellWrites("postcss --dir gen", "/repo")).toEqual([]);
    expect(shellWrites("postcss --replace", "/repo")).toEqual([]);
    expect(shellWrites("postcss - -r", "/repo")).toEqual([]);
    expect(shellWrites("postcss --config=gen src/input.css", "/repo")).toEqual([]);
    expect(shellWrites("postcss -- -o gen/output.css", "/repo")).toEqual([]);
  });
});
