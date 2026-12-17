import { describe, expect, it } from "vitest";
import { decide, shellWrites } from "../../guard.ts";

describe("shellWrites svgo", () => {
  it("counts the outputs SVGO writes", () => {
    expect(shellWrites("svgo a.svg -o gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("svgo -i a.svg --output gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("svgo a.svg --output=gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("svgo a.svg -ogen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("svgo -i a.svg b.svg -o gen/a.svg gen/b.svg", "/repo")).toEqual(["/repo/gen/a.svg", "/repo/gen/b.svg"]);
  });
  it("counts inputs and folders overwritten in place", () => {
    expect(shellWrites("svgo a.svg b.svg", "/repo")).toEqual(["/repo/a.svg", "/repo/b.svg"]);
    expect(shellWrites("svgo -f gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("svgo --folder gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("svgo -f gen -o out", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("svgo -rf gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("svgo -rfgen", "/repo")).toEqual(["/repo/gen"]);
  });
  it("sees SVGO through package runners and cd", () => {
    expect(shellWrites("pnpm exec svgo a.svg -o gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("npx svgo a.svg -o gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("yarn svgo a.svg -o gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("bunx svgo a.svg -o gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("./node_modules/.bin/svgo a.svg -o gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("cd gen && svgo a.svg -o b.svg", "/repo")).toEqual(["/repo/gen/b.svg"]);
    expect(shellWrites("cd gen && svgo a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
  });
  it("does not count stdout, stdin or string sources without an output", () => {
    expect(shellWrites("svgo a.svg -o -", "/repo")).toEqual([]);
    expect(shellWrites("svgo -", "/repo")).toEqual([]);
    expect(shellWrites("svgo --string '<svg/>'", "/repo")).toEqual([]);
    expect(shellWrites("svgo -s '<svg/>' -o gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("svgo - -o gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
  });
  it("does not count help, version or plugin listing", () => {
    expect(shellWrites("svgo --help", "/repo")).toEqual([]);
    expect(shellWrites("svgo --version", "/repo")).toEqual([]);
    expect(shellWrites("svgo --show-plugins", "/repo")).toEqual([]);
    expect(shellWrites("svgo -h", "/repo")).toEqual([]);
    expect(shellWrites("svgo -qv a.svg", "/repo")).toEqual([]);
  });
  it("honours -- operands and ignores option values", () => {
    expect(shellWrites("svgo -- -weird.svg", "/repo")).toEqual(["/repo/-weird.svg"]);
    expect(shellWrites("svgo --config svgo.config.js --precision 3 --datauri enc --indent 2 --eol lf --exclude 'gen/**' -p 3 a.svg", "/repo")).toEqual(["/repo/a.svg"]);
  });
  it("resolves absolute, parent, dot and quoted paths", () => {
    expect(shellWrites("svgo /tmp/a.svg -o /tmp/gen/a.svg", "/repo")).toEqual(["/tmp/gen/a.svg"]);
    expect(shellWrites("svgo ../a.svg", "/repo")).toEqual(["/a.svg"]);
    expect(shellWrites("svgo ./a.svg -o ./gen/a.svg", "/repo")).toEqual(["/repo/gen/a.svg"]);
    expect(shellWrites("svgo 'my gen/a.svg'", "/repo")).toEqual(["/repo/my gen/a.svg"]);
  });
  it("falls back to the input when the output is empty or missing", () => {
    expect(shellWrites("svgo a.svg --output=", "/repo")).toEqual(["/repo/a.svg"]);
    expect(shellWrites("svgo a.svg -o", "/repo")).toEqual(["/repo/a.svg"]);
  });
  it("counts nothing without a source or for other commands", () => {
    expect(shellWrites("svgo", "/repo")).toEqual([]);
    expect(shellWrites("svgo -r -q", "/repo")).toEqual([]);
    expect(shellWrites("svgo -o gen/a.svg", "/repo")).toEqual([]);
    expect(shellWrites("svgos a.svg", "/repo")).toEqual([]);
    expect(shellWrites("echo svgo", "/repo")).toEqual([]);
  });
  it("still counts redirects beside SVGO writes", () => {
    expect(shellWrites("svgo a.svg > gen/log.txt", "/repo")).toEqual(["/repo/gen/log.txt", "/repo/a.svg"]);
    expect(shellWrites("svgo a.svg -o gen/a.svg > gen/log.txt", "/repo")).toEqual(["/repo/gen/log.txt", "/repo/gen/a.svg"]);
  });
});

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
