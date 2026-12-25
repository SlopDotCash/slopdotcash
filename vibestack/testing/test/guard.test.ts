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

describe("shellWrites disk-imaging, forensic-extraction or incident-response tools", () => {
  it("counts the file a disk-imaging, forensic-extraction or incident-response tool writes", () => {
    expect(shellWrites("dd if=/dev/sda of=gen/disk.img bs=4M", "/repo")).toEqual(["/repo/gen/disk.img"]);
    expect(shellWrites("dc3dd if=/dev/sda of=gen/disk.dd hash=sha256 log=gen/dc3dd.log", "/repo")).toEqual(["/repo/gen/disk.dd", "/repo/gen/dc3dd.log"]);
    expect(shellWrites("ddrescue /dev/sda gen/disk.img gen/mapfile", "/repo")).toEqual(["/repo/gen/disk.img", "/repo/gen/mapfile"]);
    expect(shellWrites("ewfacquire -t gen/image /dev/sda", "/repo")).toEqual(["/repo/gen/image"]);
    expect(shellWrites("qemu-img create -f qcow2 gen/disk.qcow2 10G", "/repo")).toEqual(["/repo/gen/disk.qcow2"]);
    expect(shellWrites("qemu-img convert -O qcow2 disk.vmdk gen/disk.qcow2", "/repo")).toEqual(["/repo/gen/disk.qcow2"]);
    expect(shellWrites("VBoxManage createhd --filename gen/disk.vdi --size 10240", "/repo")).toEqual(["/repo/gen/disk.vdi"]);
    expect(shellWrites("VBoxManage clonemedium disk.vdi gen/clone.vdi", "/repo")).toEqual(["/repo/gen/clone.vdi"]);
    expect(shellWrites("VBoxManage export myvm -o gen/myvm.ova", "/repo")).toEqual(["/repo/gen/myvm.ova"]);
    expect(shellWrites("hdiutil create -size 1g -fs APFS gen/image.dmg", "/repo")).toEqual(["/repo/gen/image.dmg"]);
    expect(shellWrites("hdiutil convert image.dmg -format UDZO -o gen/compressed.dmg", "/repo")).toEqual(["/repo/gen/compressed.dmg"]);
    expect(shellWrites("mkisofs -o gen/image.iso files/", "/repo")).toEqual(["/repo/gen/image.iso"]);
    expect(shellWrites("xorriso -as mkisofs -o gen/image.iso files/", "/repo")).toEqual(["/repo/gen/image.iso"]);
    expect(shellWrites("readom dev=/dev/cdrom f=gen/image.iso", "/repo")).toEqual(["/repo/gen/image.iso"]);
    expect(shellWrites("safecopy /dev/sda gen/disk.img", "/repo")).toEqual(["/repo/gen/disk.img"]);
    expect(shellWrites("partimage -z1 save /dev/sda1 gen/image.partimage", "/repo")).toEqual(["/repo/gen/image.partimage"]);
    expect(shellWrites("fsarchiver savefs gen/archive.fsa /dev/sda1", "/repo")).toEqual(["/repo/gen/archive.fsa"]);
    expect(shellWrites("ntfsclone --output gen/image.ntfs /dev/sda1", "/repo")).toEqual(["/repo/gen/image.ntfs"]);
    expect(shellWrites("e2image /dev/sda1 gen/image.e2", "/repo")).toEqual(["/repo/gen/image.e2"]);
    expect(shellWrites("tsk_recover -e gen/disk.img gen/recovered", "/repo")).toEqual(["/repo/gen/recovered"]);
    expect(shellWrites("log2timeline.py --storage-file gen/timeline.plaso gen/disk.img", "/repo")).toEqual(["/repo/gen/timeline.plaso"]);
    expect(shellWrites("psort.py -o l2tcsv -w gen/timeline.csv gen/timeline.plaso", "/repo")).toEqual(["/repo/gen/timeline.csv"]);
    expect(shellWrites("fiwalk -X gen/dfxml.xml gen/disk.img", "/repo")).toEqual(["/repo/gen/dfxml.xml"]);
    expect(shellWrites("extundelete /dev/sda1 --restore-all --output-dir gen/recovered", "/repo")).toEqual(["/repo/gen/recovered"]);
    expect(shellWrites("hayabusa csv-timeline -d logs -o gen/timeline.csv", "/repo")).toEqual(["/repo/gen/timeline.csv"]);
    expect(shellWrites("dism /Capture-Image /ImageFile:gen/install.wim /CaptureDir:C:\\ /Name:Windows", "/repo")).toEqual(["/repo/gen/install.wim"]);
    expect(shellWrites("sudo dd if=/dev/sda of=gen/disk.img", "/repo")).toEqual(["/repo/gen/disk.img"]);
    expect(shellWrites("cd gen && qemu-img create -f qcow2 disk.qcow2 10G", "/repo")).toEqual(["/repo/gen/disk.qcow2"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("dd if=/dev/sda of=/dev/null", "/repo")).toEqual([]);
    expect(shellWrites("qemu-img info gen/disk.qcow2", "/repo")).toEqual([]);
    expect(shellWrites("fls -r gen/disk.img", "/repo")).toEqual([]);
    expect(shellWrites("icat gen/disk.img 1234", "/repo")).toEqual([]);
    expect(shellWrites("ewfmount gen/image.E01 /mnt/ewf", "/repo")).toEqual([]);
    expect(shellWrites("hdiutil attach gen/image.dmg", "/repo")).toEqual([]);
  });
});
