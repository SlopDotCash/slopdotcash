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

describe("shellWrites bootloader, kernel or initramfs tools", () => {
  it("counts the file a bootloader, kernel or initramfs tool writes", () => {
    expect(shellWrites("grub-mkconfig -o gen/grub.cfg", "/repo")).toEqual(["/repo/gen/grub.cfg"]);
    expect(shellWrites("grub2-mkconfig -o gen/grub.cfg", "/repo")).toEqual(["/repo/gen/grub.cfg"]);
    expect(shellWrites("grub-mkimage -o gen/core.img -O i386-pc biosdisk part_msdos", "/repo")).toEqual(["/repo/gen/core.img"]);
    expect(shellWrites("grub-mkstandalone -o gen/bootx64.efi boot/grub/grub.cfg=grub.cfg", "/repo")).toEqual(["/repo/gen/bootx64.efi"]);
    expect(shellWrites("grub-mkrescue -o gen/rescue.iso iso/", "/repo")).toEqual(["/repo/gen/rescue.iso"]);
    expect(shellWrites("grub-install --target=x86_64-efi --efi-directory=gen/efi --boot-directory=gen/boot /dev/sda", "/repo")).toEqual(["/repo/gen/efi", "/repo/gen/boot"]);
    expect(shellWrites("bootctl install --esp-path=gen/esp", "/repo")).toEqual(["/repo/gen/esp"]);
    expect(shellWrites("dracut gen/initramfs.img 6.1.0", "/repo")).toEqual(["/repo/gen/initramfs.img"]);
    expect(shellWrites("dracut --force gen/initramfs.img 6.1.0", "/repo")).toEqual(["/repo/gen/initramfs.img"]);
    expect(shellWrites("mkinitcpio -g gen/initramfs.img -k 6.1.0", "/repo")).toEqual(["/repo/gen/initramfs.img"]);
    expect(shellWrites("mkinitramfs -o gen/initrd.img 6.1.0", "/repo")).toEqual(["/repo/gen/initrd.img"]);
    expect(shellWrites("ukify build --linux=vmlinuz --initrd=initrd.img --output=gen/uki.efi", "/repo")).toEqual(["/repo/gen/uki.efi"]);
    expect(shellWrites("sbsign --key db.key --cert db.crt --output gen/vmlinuz.signed vmlinuz", "/repo")).toEqual(["/repo/gen/vmlinuz.signed"]);
    expect(shellWrites("pesign -i vmlinuz -o gen/vmlinuz.signed -s", "/repo")).toEqual(["/repo/gen/vmlinuz.signed"]);
    expect(shellWrites("extlinux --install gen/boot", "/repo")).toEqual(["/repo/gen/boot"]);
    expect(shellWrites("mkimage -A arm -O linux -T kernel -C none -a 0x8000 -e 0x8000 -d zImage gen/uImage", "/repo")).toEqual(["/repo/gen/uImage"]);
    expect(shellWrites("dtc -I dts -O dtb -o gen/board.dtb board.dts", "/repo")).toEqual(["/repo/gen/board.dtb"]);
    expect(shellWrites("fdtoverlay -i base.dtb -o gen/merged.dtb overlay.dtbo", "/repo")).toEqual(["/repo/gen/merged.dtb"]);
    expect(shellWrites("fdtput -t s gen/board.dtb / model Example", "/repo")).toEqual(["/repo/gen/board.dtb"]);
    expect(shellWrites("bcdedit /export gen/bcd.bak", "/repo")).toEqual(["/repo/gen/bcd.bak"]);
    expect(shellWrites("sudo grub-mkconfig -o gen/grub.cfg", "/repo")).toEqual(["/repo/gen/grub.cfg"]);
    expect(shellWrites("cd gen && mkinitramfs -o initrd.img 6.1.0", "/repo")).toEqual(["/repo/gen/initrd.img"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("update-grub", "/repo")).toEqual([]);
    expect(shellWrites("update-initramfs -c -k all", "/repo")).toEqual([]);
    expect(shellWrites("efibootmgr -c -d /dev/sda -p 1 -L Linux -l EFI/linux.efi", "/repo")).toEqual([]);
    expect(shellWrites("mokutil --import cert.der", "/repo")).toEqual([]);
    expect(shellWrites("sbverify --cert db.crt gen/vmlinuz.signed", "/repo")).toEqual([]);
    expect(shellWrites("mkimage -l gen/uImage", "/repo")).toEqual([]);
    expect(shellWrites("bootctl status", "/repo")).toEqual([]);
  });
});
