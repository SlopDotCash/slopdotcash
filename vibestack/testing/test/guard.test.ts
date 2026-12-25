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

describe("shellWrites download tools", () => {
  it("counts the file a download tool writes", () => {
    expect(shellWrites("curl -o gen/f.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("curl -sLo gen/f.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("curl --output=gen/f.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("curl -O https://example.com/files/f.bin", "/repo")).toEqual(["/repo/f.bin"]);
    expect(shellWrites("curl --remote-name --output-dir gen https://example.com/files/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("wget -O gen/f.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("wget --output-document=gen/f.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("wget -P gen https://example.com/files/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("wget https://example.com/files/f.bin", "/repo")).toEqual(["/repo/f.bin"]);
    expect(shellWrites("aria2c -o f.bin -d gen https://example.com/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("aria2c -d gen https://example.com/files/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("axel -o gen/f.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("yt-dlp -o gen/video.mp4 https://example.com/watch", "/repo")).toEqual(["/repo/gen/video.mp4"]);
    expect(shellWrites("gallery-dl -d gen https://example.com/gallery", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("gh release download v1 -D gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sudo curl -o gen/f.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
    expect(shellWrites("cd gen && wget https://example.com/files/f.bin", "/repo")).toEqual(["/repo/gen/f.bin"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("curl https://example.com/f.bin", "/repo")).toEqual([]);
    expect(shellWrites("curl --help", "/repo")).toEqual([]);
    expect(shellWrites("curl -o - https://example.com/f.bin", "/repo")).toEqual([]);
    expect(shellWrites("curl -o /dev/null https://example.com/f.bin", "/repo")).toEqual([]);
    expect(shellWrites("wget -O - https://example.com/f.bin", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp --get-url https://example.com/watch", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp -o gen/%(title)s.mp4 https://example.com/watch", "/repo")).toEqual([]);
    expect(shellWrites("gallery-dl --get-urls https://example.com/gallery", "/repo")).toEqual([]);
    expect(shellWrites("curl -o $OUT/f.bin https://example.com/f.bin", "/repo")).toEqual([]);
  });
});
