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

describe("shellWrites disc-image", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("xorriso -outdev gen/install.iso -map release /", "/repo")).toEqual(["/repo/gen/install.iso"]);
    expect(shellWrites("xorriso -as mkisofs -o gen/install.iso release", "/repo")).toEqual(["/repo/gen/install.iso"]);
    expect(shellWrites("mkisofs -o gen/install.iso release", "/repo")).toEqual(["/repo/gen/install.iso"]);
    expect(shellWrites("mkisofs -r -J -o gen/install.iso release", "/repo")).toEqual(["/repo/gen/install.iso"]);
    expect(shellWrites("genisoimage -o gen/install.iso release", "/repo")).toEqual(["/repo/gen/install.iso"]);
    expect(shellWrites("oscdimg release gen/install.iso", "/repo")).toEqual(["/repo/gen/install.iso"]);
    expect(shellWrites("hdiutil convert install.dmg -format UDZO -o gen/install.dmg", "/repo")).toEqual(["/repo/gen/install.dmg"]);
    expect(shellWrites("cdrskin dev=gen/install.iso -data release", "/repo")).toEqual(["/repo/gen/install.iso"]);
    expect(shellWrites("cd gen && mkisofs -o install.iso ../release", "/repo")).toEqual(["/repo/gen/install.iso"]);
    expect(shellWrites("sudo genisoimage -o gen/install.iso release", "/repo")).toEqual(["/repo/gen/install.iso"]);
    expect(shellWrites("mkisofs --help", "/repo")).toEqual([]);
    expect(shellWrites("xorriso -devices", "/repo")).toEqual([]);
    expect(shellWrites("mkisofs -o - release", "/repo")).toEqual([]);
    expect(shellWrites("genisoimage -o /dev/null release", "/repo")).toEqual([]);
    expect(shellWrites("xorriso -outdev https://example.com/install.iso -map release /", "/repo")).toEqual([]);
    expect(shellWrites("mkisofs -o $OUT release", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
