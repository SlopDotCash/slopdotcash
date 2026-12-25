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

describe("fix(guard): count the file an embroidery or braille-transcription tool writes through one table", () => {
  it("counts the family and ignores controls", () => {
    expect(shellWrites("libembroidery-convert in.dst gen/out.pes", "/repo")).toEqual(["/repo/gen/out.pes"]);
    expect(shellWrites("libembroidery-convert in.pes gen/out.dst", "/repo")).toEqual(["/repo/gen/out.dst"]);
    expect(shellWrites("embroidermodder2 in.dst gen/out.pes", "/repo")).toEqual(["/repo/gen/out.pes"]);
    expect(shellWrites("file2brl in.txt gen/out.brf", "/repo")).toEqual(["/repo/gen/out.brf"]);
    expect(shellWrites("xml2brl in.xml gen/out.brf", "/repo")).toEqual(["/repo/gen/out.brf"]);
    expect(shellWrites("cd gen && libembroidery-convert ../in.dst out.pes", "/repo")).toEqual(["/repo/gen/out.pes"]);
    expect(shellWrites("sudo file2brl in.txt gen/out.brf", "/repo")).toEqual(["/repo/gen/out.brf"]);
    expect(shellWrites("libembroidery-convert --help", "/repo")).toEqual([]);
    expect(shellWrites("file2brl in.txt -", "/repo")).toEqual([]);
    expect(shellWrites("xml2brl in.xml /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("embroidermodder2 in.dst https://example.com/out.pes", "/repo")).toEqual([]);
    expect(shellWrites("libembroidery-convert in.dst $OUT", "/repo")).toEqual([]);
    expect(shellWrites("file2brl in.txt", "/repo")).toEqual([]);
  });
});
