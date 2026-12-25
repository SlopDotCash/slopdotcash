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
  it("counts curl output files, remote names and side files", () => {
    expect(shellWrites("curl -o out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("curl -sLo out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("curl -oout.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("curl --output=out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("curl --output out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("curl -O https://example.com/dir/file.tar.gz", "/repo")).toEqual(["/repo/file.tar.gz"]);
    expect(shellWrites("curl --output-dir dl -O https://example.com/file.zip", "/repo")).toEqual(["/repo/dl/file.zip"]);
    expect(shellWrites("curl --output-dir dl -o f.zip https://example.com/file.zip", "/repo")).toEqual(["/repo/dl/f.zip"]);
    expect(shellWrites("curl -OJ https://example.com/download?id=1", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("curl --output-dir dl -OJ https://example.com/download?id=1", "/repo")).toEqual(["/repo/dl"]);
    expect(shellWrites("curl -O --url https://example.com/a.txt", "/repo")).toEqual(["/repo/a.txt"]);
    expect(shellWrites("curl -H 'X: y' -o out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("curl -D headers.txt -o out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin", "/repo/headers.txt"]);
    expect(shellWrites("curl -c cookies.txt -O https://example.com/file.txt", "/repo")).toEqual(["/repo/file.txt", "/repo/cookies.txt"]);
    expect(shellWrites("curl --trace trace.log --etag-save etag.txt -o out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin", "/repo/trace.log", "/repo/etag.txt"]);
    expect(shellWrites("curl --libcurl code.c --stderr err.log -o out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin", "/repo/code.c", "/repo/err.log"]);
    expect(shellWrites("curl --dump-header headers.txt --trace-ascii trace.txt --cookie-jar jar.txt -O https://example.com/f.bin", "/repo")).toEqual(["/repo/f.bin", "/repo/headers.txt", "/repo/trace.txt", "/repo/jar.txt"]);
    expect(shellWrites("sudo curl -o out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("env FOO=1 curl -O https://example.com/file.txt", "/repo")).toEqual(["/repo/file.txt"]);
    expect(shellWrites("cd sub && curl -o out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/sub/out.bin"]);
  });

  it("counts wget documents, prefixes, logs and derived names", () => {
    expect(shellWrites("wget https://example.com/file.zip", "/repo")).toEqual(["/repo/file.zip"]);
    expect(shellWrites("wget https://example.com/", "/repo")).toEqual(["/repo/index.html"]);
    expect(shellWrites("wget -O out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("wget --output-document=out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("wget -P dl https://example.com/file.zip", "/repo")).toEqual(["/repo/dl/file.zip"]);
    expect(shellWrites("wget --directory-prefix dl https://example.com/", "/repo")).toEqual(["/repo/dl/index.html"]);
    expect(shellWrites("wget -o wget.log https://example.com/file.zip", "/repo")).toEqual(["/repo/file.zip", "/repo/wget.log"]);
    expect(shellWrites("wget -a append.log --save-cookies cookies.txt https://example.com/f.bin", "/repo")).toEqual(["/repo/f.bin", "/repo/append.log", "/repo/cookies.txt"]);
    expect(shellWrites("wget -b https://example.com/file.zip", "/repo")).toEqual(["/repo/file.zip", "/repo/wget-log"]);
    expect(shellWrites("wget -i urls.txt", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("wget --header 'X: y' https://example.com/file.zip", "/repo")).toEqual(["/repo/file.zip"]);
    expect(shellWrites("wget2 -O out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("cd sub && wget https://example.com/file.zip", "/repo")).toEqual(["/repo/sub/file.zip"]);
  });

  it("counts aria2c and axel downloads", () => {
    expect(shellWrites("aria2c -o out.iso https://example.com/f.iso", "/repo")).toEqual(["/repo/out.iso"]);
    expect(shellWrites("aria2c -d dl https://example.com/file.iso", "/repo")).toEqual(["/repo/dl/file.iso"]);
    expect(shellWrites("aria2c -d dl -o out.iso https://example.com/f.iso", "/repo")).toEqual(["/repo/dl/out.iso"]);
    expect(shellWrites("aria2c --index-out=1=part.bin -o out.iso https://example.com/f.iso", "/repo")).toEqual(["/repo/out.iso", "/repo/part.bin"]);
    expect(shellWrites("aria2c -l aria.log --save-session session.txt https://example.com/file.iso", "/repo")).toEqual(["/repo/file.iso", "/repo/aria.log", "/repo/session.txt"]);
    expect(shellWrites("aria2c -d dl 'magnet:?xt=urn:btih:abc'", "/repo")).toEqual(["/repo/dl"]);
    expect(shellWrites("aria2c 'magnet:?xt=urn:btih:abc&dn=ubuntu.iso'", "/repo")).toEqual(["/repo/ubuntu.iso"]);
    expect(shellWrites("axel https://example.com/file.bin", "/repo")).toEqual(["/repo/file.bin"]);
    expect(shellWrites("axel -o out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("axel -o dl/ https://example.com/file.bin", "/repo")).toEqual(["/repo/dl/file.bin"]);
    expect(shellWrites("axel -n 8 -o out.bin https://example.com/f.bin", "/repo")).toEqual(["/repo/out.bin"]);
  });

  it("counts yt-dlp templates, paths and side files", () => {
    expect(shellWrites("yt-dlp https://example.com/watch?v=1", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("yt-dlp -o 'videos/%(title)s.%(ext)s' https://example.com/watch?v=1", "/repo")).toEqual(["/repo/videos"]);
    expect(shellWrites("yt-dlp -o '%(title)s.%(ext)s' https://example.com/watch?v=1", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("yt-dlp -P downloads https://example.com/watch?v=1", "/repo")).toEqual(["/repo/downloads"]);
    expect(shellWrites("yt-dlp -P home:downloads -o '%(title)s.%(ext)s' https://example.com/watch?v=1", "/repo")).toEqual(["/repo/downloads"]);
    expect(shellWrites("yt-dlp --download-archive archive.txt -o 'v/%(id)s.%(ext)s' https://example.com/watch?v=1", "/repo")).toEqual(["/repo/v", "/repo/archive.txt"]);
    expect(shellWrites("yt-dlp --cookies cookies.txt https://example.com/watch?v=1", "/repo")).toEqual(["/repo", "/repo/cookies.txt"]);
    expect(shellWrites("yt-dlp --print-to-file '%(title)s' titles.txt https://example.com/watch?v=1", "/repo")).toEqual(["/repo/titles.txt"]);
    expect(shellWrites("youtube-dl -o 'out/%(id)s.%(ext)s' https://example.com/watch?v=1", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("yt-dlp -f best -o 'v/%(id)s.%(ext)s' https://example.com/watch?v=1", "/repo")).toEqual(["/repo/v"]);
  });

  it("counts transfer tools naming a local destination", () => {
    expect(shellWrites("git clone https://github.com/user/repo.git", "/repo")).toEqual(["/repo/repo"]);
    expect(shellWrites("git clone git@github.com:user/repo.git mydir", "/repo")).toEqual(["/repo/mydir"]);
    expect(shellWrites("git clone --depth 1 https://github.com/user/repo", "/repo")).toEqual(["/repo/repo"]);
    expect(shellWrites("hg clone https://example.com/myrepo", "/repo")).toEqual(["/repo/myrepo"]);
    expect(shellWrites("svn checkout https://example.com/svn/trunk", "/repo")).toEqual(["/repo/trunk"]);
    expect(shellWrites("svn co https://example.com/svn/project work", "/repo")).toEqual(["/repo/work"]);
    expect(shellWrites("scp user@host:/tmp/file.txt local.txt", "/repo")).toEqual(["/repo/local.txt"]);
    expect(shellWrites("scp -r user@host:/tmp/dir ./copy", "/repo")).toEqual(["/repo/copy"]);
    expect(shellWrites("rsync -a user@host:/srv/data/ backup/", "/repo")).toEqual(["/repo/backup"]);
    expect(shellWrites("rsync --log-file rsync.log -a src/ dest/", "/repo")).toEqual(["/repo/dest", "/repo/rsync.log"]);
    expect(shellWrites("rclone copy remote:bucket/file localdir", "/repo")).toEqual(["/repo/localdir"]);
    expect(shellWrites("rclone sync remote:bucket ./mirror", "/repo")).toEqual(["/repo/mirror"]);
    expect(shellWrites("aws s3 cp s3://bucket/key.txt ./key.txt", "/repo")).toEqual(["/repo/key.txt"]);
    expect(shellWrites("aws s3 sync s3://bucket/prefix downloads", "/repo")).toEqual(["/repo/downloads"]);
    expect(shellWrites("gsutil cp gs://bucket/file.txt ./file.txt", "/repo")).toEqual(["/repo/file.txt"]);
    expect(shellWrites("azcopy copy https://account.blob.core.windows.net/c/f.txt ./f.txt", "/repo")).toEqual(["/repo/f.txt"]);
    expect(shellWrites("pip download -d wheels requests", "/repo")).toEqual(["/repo/wheels"]);
    expect(shellWrites("pip download requests", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("npm pack", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("npm pack --pack-destination dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("hf download org/model --local-dir model", "/repo")).toEqual(["/repo/model"]);
    expect(shellWrites("huggingface-cli download org/model", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("gdown https://drive.google.com/uc?id=abc", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("gdown -O out.pdf https://drive.google.com/uc?id=abc", "/repo")).toEqual(["/repo/out.pdf"]);
    expect(shellWrites("ipfs get QmHash123", "/repo")).toEqual(["/repo/QmHash123"]);
    expect(shellWrites("ipfs get -o out.bin QmHash123", "/repo")).toEqual(["/repo/out.bin"]);
    expect(shellWrites("you-get -o videos https://example.com/watch?v=1", "/repo")).toEqual(["/repo/videos"]);
    expect(shellWrites("lux -o videos https://example.com/watch?v=1", "/repo")).toEqual(["/repo/videos"]);
    expect(shellWrites("megaget --path downloads https://mega.nz/file/abc", "/repo")).toEqual(["/repo/downloads"]);
    expect(shellWrites("megadl https://mega.nz/file/abc", "/repo")).toEqual(["/repo"]);
  });

  it("does not count stdout, query, dry-run or remote destinations", () => {
    expect(shellWrites("curl https://example.com/file.bin", "/repo")).toEqual([]);
    expect(shellWrites("curl -o - https://example.com/file.bin", "/repo")).toEqual([]);
    expect(shellWrites("curl -o /dev/null https://example.com/file.bin", "/repo")).toEqual([]);
    expect(shellWrites("curl --help", "/repo")).toEqual([]);
    expect(shellWrites("curl --version", "/repo")).toEqual([]);
    expect(shellWrites("curl -O https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("curl -o https://example.com/out.bin https://example.com/file.bin", "/repo")).toEqual([]);
    expect(shellWrites("curl -o $OUT https://example.com/file.bin", "/repo")).toEqual([]);
    expect(shellWrites("curl -o ~other/out.bin https://example.com/file.bin", "/repo")).toEqual([]);
    expect(shellWrites("curl -o `cat name` https://example.com/file.bin", "/repo")).toEqual([]);
    expect(shellWrites("wget -O - https://example.com/file.zip", "/repo")).toEqual([]);
    expect(shellWrites("wget --spider https://example.com/file.zip", "/repo")).toEqual([]);
    expect(shellWrites("wget --help", "/repo")).toEqual([]);
    expect(shellWrites("wget --version", "/repo")).toEqual([]);
    expect(shellWrites("aria2c --dry-run https://example.com/file.iso", "/repo")).toEqual([]);
    expect(shellWrites("aria2c --help", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp --simulate https://example.com/watch?v=1", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp -F https://example.com/watch?v=1", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp --dump-json https://example.com/watch?v=1", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp --get-title https://example.com/watch?v=1", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp -s -o 'v/%(id)s.%(ext)s' https://example.com/watch?v=1", "/repo")).toEqual([]);
    expect(shellWrites("scp local.txt user@host:/tmp/file.txt", "/repo")).toEqual([]);
    expect(shellWrites("rsync -a src/ user@host:/srv/dest/", "/repo")).toEqual([]);
    expect(shellWrites("rsync --dry-run -a src/ dest/", "/repo")).toEqual([]);
    expect(shellWrites("rclone copy localdir remote:bucket", "/repo")).toEqual([]);
    expect(shellWrites("aws s3 cp ./file.txt s3://bucket/file.txt", "/repo")).toEqual([]);
    expect(shellWrites("gsutil cp ./file.txt gs://bucket/file.txt", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -o out.pdf in.md", "/repo")).toEqual([]);
    expect(shellWrites("tar -cf archive.tar src", "/repo")).toEqual([]);
    expect(shellWrites("git status", "/repo")).toEqual([]);
    expect(shellWrites("git clone --help", "/repo")).toEqual([]);
    expect(shellWrites("npm install lodash", "/repo")).toEqual([]);
    expect(shellWrites("npm pack --dry-run", "/repo")).toEqual([]);
    expect(shellWrites("pip install requests", "/repo")).toEqual([]);
    expect(shellWrites("you-get -i https://example.com/watch?v=1", "/repo")).toEqual([]);
  });
});
