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

describe("shellWrites torrent-creation", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("transmission-create -o gen/release.torrent -t udp://tracker.example:6969 release", "/repo")).toEqual(["/repo/gen/release.torrent"]);
    expect(shellWrites("transmission-create --outfile gen/release.torrent release", "/repo")).toEqual(["/repo/gen/release.torrent"]);
    expect(shellWrites("mktorrent -a udp://tracker.example:6969 -o gen/release.torrent release", "/repo")).toEqual(["/repo/gen/release.torrent"]);
    expect(shellWrites("mktorrent -o gen/release.torrent release.iso", "/repo")).toEqual(["/repo/gen/release.torrent"]);
    expect(shellWrites("torrenttools create -o gen/release.torrent release", "/repo")).toEqual(["/repo/gen/release.torrent"]);
    expect(shellWrites("imdl torrent create --input release --output gen/release.torrent", "/repo")).toEqual(["/repo/gen/release.torrent"]);
    expect(shellWrites("ctorrent -t -u udp://tracker.example:6969 -s gen/release.torrent release", "/repo")).toEqual(["/repo/gen/release.torrent"]);
    expect(shellWrites("cd gen && mktorrent -o release.torrent ../release", "/repo")).toEqual(["/repo/gen/release.torrent"]);
    expect(shellWrites("sudo transmission-create -o gen/release.torrent release", "/repo")).toEqual(["/repo/gen/release.torrent"]);
    expect(shellWrites("mktorrent --help", "/repo")).toEqual([]);
    expect(shellWrites("transmission-create release", "/repo")).toEqual([]);
    expect(shellWrites("mktorrent -o - release", "/repo")).toEqual([]);
    expect(shellWrites("mktorrent -o /dev/null release", "/repo")).toEqual([]);
    expect(shellWrites("torrenttools create -o https://example.com/release.torrent release", "/repo")).toEqual([]);
    expect(shellWrites("imdl torrent create --input release --output $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
