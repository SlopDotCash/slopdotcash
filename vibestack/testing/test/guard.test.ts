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

describe("shellWrites shuf", () => {
  it("counts the one output file shuf writes, in every option form", () => {
    expect(shellWrites("shuf -o gen/f in", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("shuf --output=gen/f in", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("shuf --out gen/f in", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("shuf -ogen/f in", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("shuf -zo gen/f in", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("shuf in -o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("shuf -e -o gen/f a b", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("shuf -i1-3 -o gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("shuf -n1 --random-source=/dev/urandom -o gen/f in", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("shuf -o gen/f -o gen/f in", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("shuf -o - in", "/repo")).toEqual(["/repo/-"]);
  });
  it("counts nothing when shuf writes to stdout or refuses the command", () => {
    expect(shellWrites("shuf in", "/repo")).toEqual([]);
    expect(shellWrites("shuf -- -o", "/repo")).toEqual([]);
    expect(shellWrites("shuf --echo -- -o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("shuf --help -o gen/f in", "/repo")).toEqual([]);
    expect(shellWrites("shuf -o gen/f --version in", "/repo")).toEqual([]);
    expect(shellWrites("shuf --bogus -o gen/f in", "/repo")).toEqual([]);
    expect(shellWrites("shuf --h -o gen/f in", "/repo")).toEqual([]);
    expect(shellWrites("shuf -Z -o gen/f in", "/repo")).toEqual([]);
    expect(shellWrites("shuf --echo=x -o gen/f a", "/repo")).toEqual([]);
    expect(shellWrites("shuf -o gen/f -o other in", "/repo")).toEqual([]);
    expect(shellWrites("shuf -e -i1-3 -o gen/f a", "/repo")).toEqual([]);
    expect(shellWrites("shuf -i1-2 -i3-4 -o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("shuf -o gen/f in extra", "/repo")).toEqual([]);
    expect(shellWrites("shuf -i1-3 -o gen/f in", "/repo")).toEqual([]);
    expect(shellWrites("shuf -n abc -o gen/f in", "/repo")).toEqual([]);
    expect(shellWrites("shuf -i 3-1 -o gen/f", "/repo")).toEqual([]);
    expect(shellWrites("shuf --output= in", "/repo")).toEqual([]);
    expect(shellWrites("shuf in -o", "/repo")).toEqual([]);
  });
});
