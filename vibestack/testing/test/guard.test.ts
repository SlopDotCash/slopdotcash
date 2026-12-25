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

describe("shellWrites root-particle", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("hadd gen/merged.root a.root b.root", "/repo")).toEqual(["/repo/gen/merged.root"]);
    expect(shellWrites("hadd -f gen/merged.root a.root b.root", "/repo")).toEqual(["/repo/gen/merged.root"]);
    expect(shellWrites("rootcp input.root gen/output.root", "/repo")).toEqual(["/repo/gen/output.root"]);
    expect(shellWrites("rootcling -f gen/dictionary.cpp -c classes.h", "/repo")).toEqual(["/repo/gen/dictionary.cpp"]);
    expect(shellWrites("genreflex classes.h -o gen/dictionary.cpp", "/repo")).toEqual(["/repo/gen/dictionary.cpp"]);
    expect(shellWrites("xrdcp input.root gen/output.root", "/repo")).toEqual(["/repo/gen/output.root"]);
    expect(shellWrites("gfal-copy input.root gen/output.root", "/repo")).toEqual(["/repo/gen/output.root"]);
    expect(shellWrites("cd gen && hadd merged.root ../a.root ../b.root", "/repo")).toEqual(["/repo/gen/merged.root"]);
    expect(shellWrites("sudo rootcp input.root gen/output.root", "/repo")).toEqual(["/repo/gen/output.root"]);
    expect(shellWrites("hadd --help", "/repo")).toEqual([]);
    expect(shellWrites("rootls input.root", "/repo")).toEqual([]);
    expect(shellWrites("hadd - a.root", "/repo")).toEqual([]);
    expect(shellWrites("rootcp input.root /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("xrdcp input.root https://example.com/output.root", "/repo")).toEqual([]);
    expect(shellWrites("genreflex classes.h -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
