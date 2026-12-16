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

describe("shellWrites sass", () => {
  it("counts the output file a Dart Sass run compiles to", () => {
    expect(shellWrites("sass src/input.scss gen/output.css", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map"]);
    expect(shellWrites("sass src/input.scss spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("npx sass src/input.scss test/traces/output.css", "/repo")).toEqual(["/repo/test/traces/output.css", "/repo/test/traces/output.css.map"]);
    expect(shellWrites("pnpm exec sass --style=compressed src/input.scss gen/output.css", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map"]);
    expect(shellWrites("sass gen/input.scss out.css", "/repo")).toEqual(["/repo/out.css", "/repo/out.css.map"]);
    expect(shellWrites("cd gen && sass ../input.scss output.css", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map"]);
    expect(shellWrites("sass --stdin gen/output.css", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map"]);
    expect(shellWrites("sass - gen/output.css", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map"]);
    expect(shellWrites("sass --load-path gen --style compressed src/input.scss out.css", "/repo")).toEqual(["/repo/out.css", "/repo/out.css.map"]);
    expect(shellWrites("sass -Igen -scompressed src/input.scss gen/output.css", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map"]);
    expect(shellWrites("sass -- src/input.scss gen/output.css", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map"]);
  });
  it("counts every output of a many-to-many Sass run", () => {
    expect(shellWrites("sass src/input.scss:gen/output.css themes:public/css", "/repo")).toEqual(["/repo/gen/output.css", "/repo/gen/output.css.map", "/repo/public/css"]);
    expect(shellWrites("sass --watch themes:gen/css", "/repo")).toEqual(["/repo/gen/css"]);
    expect(shellWrites("sass --update src/a.scss:gen/a.css src/b.scss:gen/b.css", "/repo")).toEqual(["/repo/gen/a.css", "/repo/gen/a.css.map", "/repo/gen/b.css", "/repo/gen/b.css.map"]);
    expect(shellWrites("sass gen/", "/repo")).toEqual(["/repo/gen"]);
  });
  it("does not count a Sass run that prints instead of writing", () => {
    expect(shellWrites("sass src/input.scss", "/repo")).toEqual([]);
    expect(shellWrites("sass --stdin", "/repo")).toEqual([]);
    expect(shellWrites("sass -", "/repo")).toEqual([]);
    expect(shellWrites("sass src/input.scss -", "/repo")).toEqual([]);
    expect(shellWrites("sass --help src/input.scss gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("sass -h", "/repo")).toEqual([]);
    expect(shellWrites("sass --version", "/repo")).toEqual([]);
    expect(shellWrites("sass --interactive", "/repo")).toEqual([]);
    expect(shellWrites("sass --load-path gen src/input.scss", "/repo")).toEqual([]);
    expect(shellWrites("sass -I gen src/input.scss", "/repo")).toEqual([]);
    expect(shellWrites("sass --style=gen/output.css src/input.scss", "/repo")).toEqual([]);
  });
  it("counts no source map when Sass is told not to write one", () => {
    expect(shellWrites("sass --no-source-map src/input.scss gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("sass --embed-source-map src/input.scss gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
  });
});
