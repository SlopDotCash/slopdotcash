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

describe("count the whole output-file family as writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("gcc -o gen/f main.c", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("gcc -ogen/f main.c", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("curl -o gen/f https://x.test/a", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("curl --output=gen/f https://x.test/a", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("wget -O gen/f https://x.test/a", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("tar -cf gen/f.tar src", "/repo")).toEqual(["/repo/gen/f.tar"]);
    expect(shellWrites("tar --file=gen/f.tar -c src", "/repo")).toEqual(["/repo/gen/f.tar"]);
    expect(shellWrites("pandoc -o gen/f.pdf in.md", "/repo")).toEqual(["/repo/gen/f.pdf"]);
    expect(shellWrites("esbuild src.ts --outfile=gen/f.js", "/repo")).toEqual(["/repo/gen/f.js"]);
    expect(shellWrites("go build -o gen/f .", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("rustc -o gen/f main.rs", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("grep -o pattern gen/f", "/repo")).toEqual([]);
    expect(shellWrites("curl https://x.test/a", "/repo")).toEqual([]);
    expect(shellWrites("tar -tf gen/f.tar", "/repo")).toEqual([]);
    expect(shellWrites("gcc -c main.c", "/repo")).toEqual([]);
  });
});
