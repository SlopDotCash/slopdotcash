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

describe("shellWrites binary-conversion", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("xxd firmware.bin gen/firmware.hex", "/repo")).toEqual(["/repo/gen/firmware.hex"]);
    expect(shellWrites("xxd -r firmware.hex gen/firmware.bin", "/repo")).toEqual(["/repo/gen/firmware.bin"]);
    expect(shellWrites("srec_cat firmware.hex -Intel -o gen/firmware.bin -Binary", "/repo")).toEqual(["/repo/gen/firmware.bin"]);
    expect(shellWrites("objcopy -O binary firmware.elf gen/firmware.bin", "/repo")).toEqual(["/repo/gen/firmware.bin"]);
    expect(shellWrites("objcopy firmware.elf gen/stripped.elf", "/repo")).toEqual(["/repo/gen/stripped.elf"]);
    expect(shellWrites("objcopy -R .comment firmware.elf gen/stripped.elf", "/repo")).toEqual(["/repo/gen/stripped.elf"]);
    expect(shellWrites("kdiff3 base.txt left.txt right.txt -o gen/merged.txt", "/repo")).toEqual(["/repo/gen/merged.txt"]);
    expect(shellWrites("cd gen && xxd ../firmware.bin firmware.hex", "/repo")).toEqual(["/repo/gen/firmware.hex"]);
    expect(shellWrites("sudo objcopy -O binary firmware.elf gen/firmware.bin", "/repo")).toEqual(["/repo/gen/firmware.bin"]);
    expect(shellWrites("xxd --help", "/repo")).toEqual([]);
    expect(shellWrites("xxd firmware.bin", "/repo")).toEqual([]);
    expect(shellWrites("xxd firmware.bin -", "/repo")).toEqual([]);
    expect(shellWrites("srec_cat firmware.hex -Intel -o /dev/null -Binary", "/repo")).toEqual([]);
    expect(shellWrites("kdiff3 base.txt left.txt -o https://example.com/merged.txt", "/repo")).toEqual([]);
    expect(shellWrites("objcopy firmware.elf $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
