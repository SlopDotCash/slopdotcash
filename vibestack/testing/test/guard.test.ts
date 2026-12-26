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

describe("shellWrites firmware-tool", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("esptool merge_bin -o gen/merged.bin 0x0 bootloader.bin 0x10000 app.bin", "/repo")).toEqual(["/repo/gen/merged.bin"]);
    expect(shellWrites("esptool.py elf2image --output gen/firmware.bin firmware.elf", "/repo")).toEqual(["/repo/gen/firmware.bin"]);
    expect(shellWrites("openocd -l gen/openocd.log -f board.cfg", "/repo")).toEqual(["/repo/gen/openocd.log"]);
    expect(shellWrites("st-flash read gen/flash.bin 0x8000000 0x10000", "/repo")).toEqual(["/repo/gen/flash.bin"]);
    expect(shellWrites("stm32flash -r gen/flash.bin /dev/ttyUSB0", "/repo")).toEqual(["/repo/gen/flash.bin"]);
    expect(shellWrites("picotool save gen/flash.uf2", "/repo")).toEqual(["/repo/gen/flash.uf2"]);
    expect(shellWrites("bossac --read=gen/flash.bin", "/repo")).toEqual(["/repo/gen/flash.bin"]);
    expect(shellWrites("cd gen && esptool merge_bin -o merged.bin 0x0 ../bootloader.bin", "/repo")).toEqual(["/repo/gen/merged.bin"]);
    expect(shellWrites("sudo st-flash read gen/flash.bin 0x8000000 0x10000", "/repo")).toEqual(["/repo/gen/flash.bin"]);
    expect(shellWrites("esptool --help", "/repo")).toEqual([]);
    expect(shellWrites("st-flash write firmware.bin 0x8000000", "/repo")).toEqual([]);
    expect(shellWrites("stm32flash -w firmware.bin /dev/ttyUSB0", "/repo")).toEqual([]);
    expect(shellWrites("esptool merge_bin -o - 0x0 bootloader.bin", "/repo")).toEqual([]);
    expect(shellWrites("openocd -l /dev/null -f board.cfg", "/repo")).toEqual([]);
    expect(shellWrites("picotool save https://example.com/flash.uf2", "/repo")).toEqual([]);
    expect(shellWrites("stm32flash -r $OUT /dev/ttyUSB0", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
