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

describe("shellWrites libguestfs", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("virt-builder fedora-40 -o gen/fedora.qcow2", "/repo")).toEqual(["/repo/gen/fedora.qcow2"]);
    expect(shellWrites("virt-builder debian-12 --output gen/debian.qcow2 --format qcow2", "/repo")).toEqual(["/repo/gen/debian.qcow2"]);
    expect(shellWrites("virt-make-fs --format=qcow2 release gen/release.qcow2", "/repo")).toEqual(["/repo/gen/release.qcow2"]);
    expect(shellWrites("virt-resize --expand /dev/sda1 old.img gen/new.img", "/repo")).toEqual(["/repo/gen/new.img"]);
    expect(shellWrites("virt-sparsify disk.img gen/sparse.img", "/repo")).toEqual(["/repo/gen/sparse.img"]);
    expect(shellWrites("virt-tar-out disk.img / gen/root.tar", "/repo")).toEqual(["/repo/gen/root.tar"]);
    expect(shellWrites("cd gen && virt-builder fedora-40 -o fedora.qcow2", "/repo")).toEqual(["/repo/gen/fedora.qcow2"]);
    expect(shellWrites("sudo virt-sparsify disk.img gen/sparse.img", "/repo")).toEqual(["/repo/gen/sparse.img"]);
    expect(shellWrites("virt-builder --help", "/repo")).toEqual([]);
    expect(shellWrites("virt-inspector disk.img", "/repo")).toEqual([]);
    expect(shellWrites("virt-builder fedora-40 -o -", "/repo")).toEqual([]);
    expect(shellWrites("virt-builder fedora-40 -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("virt-builder fedora-40 -o https://example.com/fedora.qcow2", "/repo")).toEqual([]);
    expect(shellWrites("virt-sparsify disk.img $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
