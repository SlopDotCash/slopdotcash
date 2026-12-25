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

describe("shellWrites download", () => {
  it("counts the file a download tool writes, and only that file", () => {
    expect(shellWrites("aria2c -o gen/file.zip https://example.com/file.zip", "/repo")).toEqual(["/repo/gen/file.zip"]);
    expect(shellWrites("aria2c --out=gen/file.zip https://example.com/file.zip", "/repo")).toEqual(["/repo/gen/file.zip"]);
    expect(shellWrites("yt-dlp -o gen/video.mp4 https://example.com/watch", "/repo")).toEqual(["/repo/gen/video.mp4"]);
    expect(shellWrites("youtube-dl --output gen/video.mp4 https://example.com/watch", "/repo")).toEqual(["/repo/gen/video.mp4"]);
    expect(shellWrites("gallery-dl -d gen https://example.com/gallery", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("spotdl download https://example.com/track --output gen/song.mp3", "/repo")).toEqual(["/repo/gen/song.mp3"]);
    expect(shellWrites("streamlink https://example.com/stream best -o gen/stream.ts", "/repo")).toEqual(["/repo/gen/stream.ts"]);
    expect(shellWrites("axel -o gen/file.zip https://example.com/file.zip", "/repo")).toEqual(["/repo/gen/file.zip"]);
    expect(shellWrites("gdown https://example.com/file -O gen/file.zip", "/repo")).toEqual(["/repo/gen/file.zip"]);
    expect(shellWrites("http --download https://example.com/file.zip --output gen/file.zip", "/repo")).toEqual(["/repo/gen/file.zip"]);
    expect(shellWrites("xh --download https://example.com/file.zip -o gen/file.zip", "/repo")).toEqual(["/repo/gen/file.zip"]);
    expect(shellWrites("twitch-dl download 12345 -o gen/video.mp4", "/repo")).toEqual(["/repo/gen/video.mp4"]);
    expect(shellWrites("you-get -o gen https://example.com/watch", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("lux -o gen https://example.com/watch", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("rclone copy remote:report.txt gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("cd gen && yt-dlp -o video.mp4 https://example.com/watch", "/repo")).toEqual(["/repo/gen/video.mp4"]);
    expect(shellWrites("yt-dlp https://example.com/watch", "/repo")).toEqual([]);
    expect(shellWrites("aria2c https://example.com/file.zip", "/repo")).toEqual([]);
    expect(shellWrites("aria2c -o -", "/repo")).toEqual([]);
    expect(shellWrites("aria2c -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("aria2c -o https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("aria2c -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("aria2c --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
