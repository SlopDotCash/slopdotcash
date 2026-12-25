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

describe("shellWrites system-administration, service-manager or storage tools", () => {
  it("counts the file a system-administration, service-manager or storage tool writes", () => {
    expect(shellWrites("sgdisk --backup=gen/gpt.bak /dev/sda", "/repo")).toEqual(["/repo/gen/gpt.bak"]);
    expect(shellWrites("vgcfgbackup -f gen/vg.bak vg0", "/repo")).toEqual(["/repo/gen/vg.bak"]);
    expect(shellWrites("btrfs send -f gen/snap.btrfs /snapshots/root", "/repo")).toEqual(["/repo/gen/snap.btrfs"]);
    expect(shellWrites("dump -0 -f gen/root.dump /dev/sda1", "/repo")).toEqual(["/repo/gen/root.dump"]);
    expect(shellWrites("xfsdump -f gen/xfs.dump /", "/repo")).toEqual(["/repo/gen/xfs.dump"]);
    expect(shellWrites("logrotate --state gen/logrotate.state /etc/logrotate.conf", "/repo")).toEqual(["/repo/gen/logrotate.state"]);
    expect(shellWrites("iptables-save -f gen/rules.v4", "/repo")).toEqual(["/repo/gen/rules.v4"]);
    expect(shellWrites("ip6tables-save -f gen/rules.v6", "/repo")).toEqual(["/repo/gen/rules.v6"]);
    expect(shellWrites("systemd-journal-remote --output=gen/remote.journal /var/log/journal/remote.journal", "/repo")).toEqual(["/repo/gen/remote.journal"]);
    expect(shellWrites("coredumpctl dump 1234 --output gen/core.dump", "/repo")).toEqual(["/repo/gen/core.dump"]);
    expect(shellWrites("visudo -f gen/sudoers.d/app", "/repo")).toEqual(["/repo/gen/sudoers.d/app"]);
    expect(shellWrites("ldconfig -C gen/ld.so.cache", "/repo")).toEqual(["/repo/gen/ld.so.cache"]);
    expect(shellWrites("mkswap gen/swapfile", "/repo")).toEqual(["/repo/gen/swapfile"]);
    expect(shellWrites("fallocate -l 1G gen/swapfile", "/repo")).toEqual(["/repo/gen/swapfile"]);
    expect(shellWrites("truncate -s 1G gen/disk.img", "/repo")).toEqual(["/repo/gen/disk.img"]);
    expect(shellWrites("shred -n 1 gen/secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt"]);
    expect(shellWrites("rsync -a src/ gen/backup/", "/repo")).toEqual(["/repo/gen/backup"]);
    expect(shellWrites("sudo sgdisk --backup=gen/gpt.bak /dev/sda", "/repo")).toEqual(["/repo/gen/gpt.bak"]);
    expect(shellWrites("cd gen && fallocate -l 1G swapfile", "/repo")).toEqual(["/repo/gen/swapfile"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("systemctl enable nginx.service", "/repo")).toEqual([]);
    expect(shellWrites("systemctl start nginx.service", "/repo")).toEqual([]);
    expect(shellWrites("journalctl -u nginx", "/repo")).toEqual([]);
    expect(shellWrites("sgdisk -p /dev/sda", "/repo")).toEqual([]);
    expect(shellWrites("rsync -a src/ user@example.com:/srv/backup/", "/repo")).toEqual([]);
    expect(shellWrites("iptables -L", "/repo")).toEqual([]);
    expect(shellWrites("coredumpctl list", "/repo")).toEqual([]);
  });
});
