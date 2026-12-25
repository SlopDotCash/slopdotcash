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

describe("shellWrites wireless-credential", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("airodump-ng -w gen/capture wlan0mon", "/repo")).toEqual(["/repo/gen/capture"]);
    expect(shellWrites("airodump-ng --write gen/capture --output-format pcap wlan0mon", "/repo")).toEqual(["/repo/gen/capture"]);
    expect(shellWrites("aircrack-ng -w wordlist.txt -l gen/key.txt capture.cap", "/repo")).toEqual(["/repo/gen/key.txt"]);
    expect(shellWrites("hcxdumptool -i wlan0 -o gen/dump.pcapng", "/repo")).toEqual(["/repo/gen/dump.pcapng"]);
    expect(shellWrites("medusa -h host -u admin -P passwords.txt -O gen/results.txt", "/repo")).toEqual(["/repo/gen/results.txt"]);
    expect(shellWrites("ncrack -U users.txt -P passwords.txt -oN gen/results.txt ssh://host", "/repo")).toEqual(["/repo/gen/results.txt"]);
    expect(shellWrites("ncrack -U users.txt -P passwords.txt -oX gen/results.xml ssh://host", "/repo")).toEqual(["/repo/gen/results.xml"]);
    expect(shellWrites("ncrack -U users.txt -P passwords.txt -oA gen/results ssh://host", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("reaver -i wlan0mon -b 00:11:22:33:44:55 -o gen/session.txt", "/repo")).toEqual(["/repo/gen/session.txt"]);
    expect(shellWrites("bully wlan0mon -b 00:11:22:33:44:55 -o gen/session.txt", "/repo")).toEqual(["/repo/gen/session.txt"]);
    expect(shellWrites("cd gen && airodump-ng -w capture wlan0mon", "/repo")).toEqual(["/repo/gen/capture"]);
    expect(shellWrites("sudo hcxdumptool -i wlan0 -o gen/dump.pcapng", "/repo")).toEqual(["/repo/gen/dump.pcapng"]);
    expect(shellWrites("airodump-ng --help", "/repo")).toEqual([]);
    expect(shellWrites("aircrack-ng capture.cap", "/repo")).toEqual([]);
    expect(shellWrites("airodump-ng -w - wlan0mon", "/repo")).toEqual([]);
    expect(shellWrites("medusa -O /dev/null -h host", "/repo")).toEqual([]);
    expect(shellWrites("ncrack -oN https://example.com/results.txt ssh://host", "/repo")).toEqual([]);
    expect(shellWrites("hcxdumptool -i wlan0 -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
