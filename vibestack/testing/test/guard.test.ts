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
    expect(shellWrites("curl -o gen/f.zip https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("curl -sLo gen/f.zip https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("curl --output=gen/f.zip https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("curl -O --output-dir gen https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("curl --output-dir gen -o f.zip https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("cd gen && curl -O https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("cd gen && curl -OJ https://example.com/download", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("curl -D gen/headers.txt -c gen/cookies.txt -o f.zip https://example.com/f.zip", "/repo")).toEqual(["/repo/f.zip", "/repo/gen/headers.txt", "/repo/gen/cookies.txt"]);
    expect(shellWrites("curl --url https://example.com/f.zip -o gen/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("wget -O gen/f.zip https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("wget -P gen https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("wget -P gen https://example.com/", "/repo")).toEqual(["/repo/gen/index.html"]);
    expect(shellWrites("cd gen && wget https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("sudo wget -P gen https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("wget -b -P gen https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip", "/repo/wget-log"]);
    expect(shellWrites("wget -o gen/wget.log -P gen https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip", "/repo/gen/wget.log"]);
    expect(shellWrites("wget --save-cookies gen/cookies.txt https://example.com/f.zip", "/repo")).toEqual(["/repo/f.zip", "/repo/gen/cookies.txt"]);
    expect(shellWrites("wget -i urls.txt -P gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("aria2c -d gen -o f.zip https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("aria2c -d gen https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("aria2c --index-out=1=gen/f.zip -d gen https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("aria2c -d gen magnet:?xt=urn:btih:abc", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("aria2c --save-session gen/session.txt -d gen https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip", "/repo/gen/session.txt"]);
    expect(shellWrites("axel -o gen/f.zip https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("axel -o gen/ https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("cd gen && axel https://example.com/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("yt-dlp -o gen/%(title)s.%(ext)s https://example.com/watch?v=1", "/repo")).toEqual(["/repo/gen/file.file"]);
    expect(shellWrites("yt-dlp -P gen https://example.com/watch?v=1", "/repo")).toEqual(["/repo/gen/file.file"]);
    expect(shellWrites("yt-dlp --download-archive gen/archive.txt -P gen https://example.com/watch?v=1", "/repo")).toEqual(["/repo/gen/file.file", "/repo/gen/archive.txt"]);
    expect(shellWrites("yt-dlp --print-to-file title gen/title.txt https://example.com/watch?v=1", "/repo")).toEqual(["/repo/file.file", "/repo/gen/title.txt"]);
    expect(shellWrites("youtube-dl -o gen/%(id)s.%(ext)s https://example.com/watch?v=1", "/repo")).toEqual(["/repo/gen/file.file"]);
    expect(shellWrites("git clone https://github.com/example/project.git gen/project", "/repo")).toEqual(["/repo/gen/project"]);
    expect(shellWrites("cd gen && git clone https://github.com/example/project.git", "/repo")).toEqual(["/repo/gen/project"]);
    expect(shellWrites("scp host:f.zip gen/", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("rsync -avz host:/data/f.zip gen/", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("rclone copy remote:bucket gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("aws s3 cp s3://bucket/f.zip gen/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("gsutil -m cp gs://bucket/f.zip gen/f.zip", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("pip download -d gen requests", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npm pack --pack-destination gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hf download org/model file.bin --local-dir gen", "/repo")).toEqual(["/repo/gen/file.bin"]);
    expect(shellWrites("gdown -O gen/f.zip 1AbC", "/repo")).toEqual(["/repo/gen/f.zip"]);
    expect(shellWrites("ipfs get -o gen/file QmHash", "/repo")).toEqual(["/repo/gen/file"]);
    expect(shellWrites("you-get -o gen https://example.com/watch?v=1", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("lux -o gen https://example.com/watch?v=1", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count download runs that name no new local file", () => {
    expect(shellWrites("curl https://example.com/f.zip", "/repo")).toEqual([]);
    expect(shellWrites("curl -o - https://example.com/f.zip", "/repo")).toEqual([]);
    expect(shellWrites("curl --help", "/repo")).toEqual([]);
    expect(shellWrites("curl -O https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("wget -O - https://example.com/f.zip", "/repo")).toEqual([]);
    expect(shellWrites("wget --spider https://example.com/f.zip", "/repo")).toEqual([]);
    expect(shellWrites("aria2c --dry-run -d gen https://example.com/f.zip", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp --simulate https://example.com/watch?v=1", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp -F https://example.com/watch?v=1", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp --get-title https://example.com/watch?v=1", "/repo")).toEqual([]);
    expect(shellWrites("git status", "/repo")).toEqual([]);
    expect(shellWrites("scp gen/f.zip host:/data/", "/repo")).toEqual([]);
    expect(shellWrites("rclone copy gen remote:bucket", "/repo")).toEqual([]);
    expect(shellWrites("aws s3 cp gen/f.zip s3://bucket/f.zip", "/repo")).toEqual([]);
    expect(shellWrites("pandoc in.md -o gen/out.pdf", "/repo")).toEqual([]);
    expect(shellWrites("tar -xf archive.tar -C gen", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/f", "/repo")).toEqual(["/repo/gen/f"]);
  });
});
