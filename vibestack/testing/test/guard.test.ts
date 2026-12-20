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
  it("counts where a curl, wget, aria2c, axel, fetch, httpie, yt-dlp, gallery-dl or gh download run saves what it fetches", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["curl -o gen/f https://x.test/f", ["/repo/gen/f"]],
    ["curl --output gen/f https://x.test/f", ["/repo/gen/f"]],
    ["curl --output=gen/f https://x.test/f", ["/repo/gen/f"]],
    ["curl -ogen/f https://x.test/f", ["/repo/gen/f"]],
    ["curl -fsSLo gen/f https://x.test/f", ["/repo/gen/f"]],
    ["curl -O https://x.test/a/f.tgz", ["/repo/f.tgz"]],
    ["curl --remote-name https://x.test/a/f.tgz", ["/repo/f.tgz"]],
    ["cd gen && curl -O https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["curl --output-dir gen -O https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["curl --output-dir gen -o f https://x.test/f", ["/repo/gen/f"]],
    ["curl -o gen/a https://x.test/a -o gen/b https://x.test/b", ["/repo/gen/a","/repo/gen/b"]],
    ["curl -O https://x.test/a -O https://x.test/b", ["/repo/a","/repo/b"]],
    ["curl --remote-name-all https://x.test/a https://x.test/b", ["/repo/a","/repo/b"]],
    ["curl https://x.test/a --remote-name-all https://x.test/b", ["/repo/a","/repo/b"]],
    ["curl -o gen/a https://x.test/a https://x.test/b", ["/repo/gen/a"]],
    ["curl --url https://x.test/f -o gen/f", ["/repo/gen/f"]],
    ["curl -J -O https://x.test/f", ["/repo"]],
    ["curl --output-dir gen -J -O https://x.test/f", ["/repo/gen"]],
    ["curl -O 'https://x.test/f.tgz?token=1'", ["/repo/f.tgz"]],
    ["curl -O https://x.test/{a,b}.tgz", ["/repo/a.tgz","/repo/b.tgz"]],
    ["curl -o 'gen/#1.tgz' https://x.test/{a,b}.tgz", ["/repo/gen/a.tgz","/repo/gen/b.tgz"]],
    ["curl -O https://x.test/f[1-3].tgz", ["/repo/f1.tgz","/repo/f2.tgz","/repo/f3.tgz"]],
    ["curl -g -O 'https://x.test/{a,b}'", ["/repo/{a,b}"]],
    ["curl --output-dir gen -O https://x.test/{a,b}/{1,2}.tgz", ["/repo/gen/1.tgz","/repo/gen/2.tgz","/repo/gen/1.tgz","/repo/gen/2.tgz"]],
    ["curl -o 'gen/#1-#2.tgz' https://x.test/{a,b}/{1,2}.tgz", ["/repo/gen/a-1.tgz","/repo/gen/a-2.tgz","/repo/gen/b-1.tgz","/repo/gen/b-2.tgz"]],
    ["curl -o 'gen/#1.tgz' https://x.test/f[05-07].tgz", ["/repo/gen/05.tgz","/repo/gen/06.tgz","/repo/gen/07.tgz"]],
    ["curl -O 'https://x.test/f[3-1].tgz'", ["/repo/f3.tgz","/repo/f2.tgz","/repo/f1.tgz"]],
    ["curl -O 'https://x.test/f[a-c].tgz'", ["/repo/fa.tgz","/repo/fb.tgz","/repo/fc.tgz"]],
    ["curl -O 'https://x.test/f[c-a].tgz'", ["/repo/fc.tgz","/repo/fb.tgz","/repo/fa.tgz"]],
    ["curl -l -o gen/f ftp://x.test/f", ["/repo/gen/f"]],
    ["curl --list-only -o gen/f ftp://x.test/f", ["/repo/gen/f"]],
    ["curl --certinfo -o gen/f https://x.test/f", ["/repo/gen/f"]],
    ["curl --tftp-no-options -o gen/f tftp://x.test/f", ["/repo/gen/f"]],
    ["curl -H 'X-Name: gen/f' -o gen/out https://x.test/f", ["/repo/gen/out"]],
    ["curl -A gen/agent -e gen/ref -o gen/out https://x.test/f", ["/repo/gen/out"]],
    ["curl -u user:pass --retry 3 -m 30 -o gen/out https://x.test/f", ["/repo/gen/out"]],
    ["curl -d @gen/body -o gen/out https://x.test/f", ["/repo/gen/out"]],
    ["curl --data-binary @gen/body --output gen/out https://x.test/f", ["/repo/gen/out"]],
    ["sudo curl -o gen/f https://x.test/f", ["/repo/gen/f"]],
    ["pnpm exec curl -o gen/f https://x.test/f", ["/repo/gen/f"]],
    ["/usr/bin/curl -o gen/f https://x.test/f", ["/repo/gen/f"]],
    ["curlie -o gen/f https://x.test/f", ["/repo/gen/f"]],
    ["curl -D gen/headers https://x.test/f", ["/repo/gen/headers"]],
    ["curl --dump-header gen/headers -o gen/f https://x.test/f", ["/repo/gen/f","/repo/gen/headers"]],
    ["curl -c gen/cookies https://x.test/f", ["/repo/gen/cookies"]],
    ["curl --cookie-jar gen/cookies -O https://x.test/f", ["/repo/f","/repo/gen/cookies"]],
    ["curl --trace gen/trace https://x.test/f", ["/repo/gen/trace"]],
    ["curl --trace-ascii gen/trace https://x.test/f", ["/repo/gen/trace"]],
    ["curl --stderr gen/log -o gen/f https://x.test/f", ["/repo/gen/f","/repo/gen/log"]],
    ["curl --etag-save gen/etag https://x.test/f", ["/repo/gen/etag"]],
    ["curl --libcurl gen/code.c https://x.test/f", ["/repo/gen/code.c"]],
    ["wget https://x.test/f.tgz", ["/repo/f.tgz"]],
    ["wget https://x.test/a/f.tgz https://x.test/g.tgz", ["/repo/f.tgz","/repo/g.tgz"]],
    ["wget -P gen https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["wget --directory-prefix=gen https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["wget -Pgen https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["cd gen && wget https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["wget -O gen/f https://x.test/f", ["/repo/gen/f"]],
    ["wget --output-document=gen/f https://x.test/f", ["/repo/gen/f"]],
    ["wget -O gen/f https://x.test/a https://x.test/b", ["/repo/gen/f"]],
    ["wget https://x.test/", ["/repo/index.html"]],
    ["wget -P gen https://x.test/", ["/repo/gen/index.html"]],
    ["wget 'https://x.test/f?x=1'", ["/repo/f?x=1"]],
    ["wget -r https://x.test/docs/", ["/repo"]],
    ["wget -r -P gen https://x.test/docs/", ["/repo/gen"]],
    ["wget -p -P gen https://x.test/page", ["/repo/gen"]],
    ["wget --content-disposition -P gen https://x.test/f", ["/repo/gen"]],
    ["wget -E -P gen https://x.test/page", ["/repo/gen"]],
    ["wget -i gen/urls.txt -P gen", ["/repo/gen"]],
    ["wget -U gen/agent -P gen https://x.test/f", ["/repo/gen/f"]],
    ["wget --header='X: gen/f' -P gen https://x.test/f", ["/repo/gen/f"]],
    ["wget -o gen/log https://x.test/f", ["/repo/f","/repo/gen/log"]],
    ["wget --output-file gen/log -O gen/f https://x.test/f", ["/repo/gen/f","/repo/gen/log"]],
    ["wget -a gen/log https://x.test/f", ["/repo/f","/repo/gen/log"]],
    ["wget --save-cookies gen/cookies https://x.test/f", ["/repo/f","/repo/gen/cookies"]],
    ["wget --warc-file gen/capture https://x.test/f", ["/repo/f","/repo/gen/capture.warc.gz"]],
    ["busybox wget -O gen/f https://x.test/f", ["/repo/gen/f"]],
    ["wget2 -P gen https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["wget2 -O gen/f https://x.test/f", ["/repo/gen/f"]],
    ["aria2c https://x.test/f.tgz", ["/repo/f.tgz"]],
    ["aria2c -d gen https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["aria2c --dir=gen https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["aria2c -d gen -o f.tgz https://x.test/x", ["/repo/gen/f.tgz"]],
    ["aria2c --out=gen/f.tgz https://x.test/x", ["/repo/gen/f.tgz"]],
    ["aria2c -x 4 -s 4 -j 2 -d gen https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["aria2c -i gen/urls.txt -d gen", ["/repo/gen"]],
    ["aria2c -d gen gen/a.torrent", ["/repo/gen"]],
    ["aria2c -d gen 'magnet:?xt=urn:btih:abc'", ["/repo/gen"]],
    ["aria2c --index-out=1=gen/f -d gen/out gen/a.torrent", ["/repo/gen/out/gen/f"]],
    ["aria2c -P -d gen https://x.test/{a,b}.tgz", ["/repo/gen/a.tgz","/repo/gen/b.tgz"]],
    ["aria2c --header='X: gen/f' -d gen https://x.test/f", ["/repo/gen/f"]],
    ["aria2c -l gen/log -d gen https://x.test/f", ["/repo/gen/f","/repo/gen/log"]],
    ["aria2c --save-session gen/session -d gen https://x.test/f", ["/repo/gen/f","/repo/gen/session"]],
    ["aria2c --save-cookies gen/cookies https://x.test/f", ["/repo/f","/repo/gen/cookies"]],
    ["axel https://x.test/f.tgz", ["/repo/f.tgz"]],
    ["axel -o gen/f.tgz https://x.test/x", ["/repo/gen/f.tgz"]],
    ["axel --output=gen/ https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["axel -n 8 -s 1000 -o gen/f https://x.test/x", ["/repo/gen/f"]],
    ["fetch https://x.test/f.tgz", ["/repo/f.tgz"]],
    ["fetch -o gen/f https://x.test/x", ["/repo/gen/f"]],
    ["fetch -o gen/ https://x.test/f.tgz", ["/repo/gen/f.tgz"]],
    ["http --download https://x.test/f.tgz", ["/repo/f.tgz"]],
    ["http -d https://x.test/f.tgz", ["/repo/f.tgz"]],
    ["http --output gen/f https://x.test/x", ["/repo/gen/f"]],
    ["http -o gen/f GET https://x.test/x", ["/repo/gen/f"]],
    ["http --download --output gen/f https://x.test/x", ["/repo/gen/f"]],
    ["http --session gen/session https://x.test/f", ["/repo/gen/session"]],
    ["http --auth user:pass --download https://x.test/f.tgz", ["/repo/f.tgz"]],
    ["https --download https://x.test/f.tgz", ["/repo/f.tgz"]],
    ["xh --download https://x.test/f.tgz", ["/repo/f.tgz"]],
    ["xh -o gen/f https://x.test/x", ["/repo/gen/f"]],
    ["xh --session gen/session --download https://x.test/f.tgz", ["/repo/f.tgz","/repo/gen/session"]],
    ["yt-dlp https://x.test/watch?v=1", ["/repo"]],
    ["yt-dlp -P gen https://x.test/watch?v=1", ["/repo/gen"]],
    ["yt-dlp --paths home:gen https://x.test/watch?v=1", ["/repo/gen"]],
    ["yt-dlp -o 'gen/%(title)s.%(ext)s' https://x.test/watch?v=1", ["/repo/gen"]],
    ["yt-dlp -o gen/video.mp4 https://x.test/watch?v=1", ["/repo/gen/video.mp4"]],
    ["yt-dlp -f best -r 1M -P gen https://x.test/watch?v=1", ["/repo/gen"]],
    ["yt-dlp --download-archive gen/archive.txt -P gen https://x.test/watch?v=1", ["/repo/gen","/repo/gen/archive.txt"]],
    ["yt-dlp --cookies gen/cookies.txt -P gen https://x.test/watch?v=1", ["/repo/gen","/repo/gen/cookies.txt"]],
    ["yt-dlp -a gen/urls.txt -P gen", ["/repo/gen"]],
    ["yt-dlp --print-to-file title gen/title.txt -P gen https://x.test/watch?v=1", ["/repo/gen","/repo/gen/title.txt"]],
    ["yt-dlp --write-info-json --skip-download -P gen https://x.test/watch?v=1", ["/repo/gen"]],
    ["uv run yt-dlp -P gen https://x.test/watch?v=1", ["/repo/gen"]],
    ["youtube-dl -o 'gen/%(title)s.%(ext)s' https://x.test/watch?v=1", ["/repo/gen"]],
    ["gallery-dl https://x.test/gallery/1", ["/repo/gallery-dl"]],
    ["gallery-dl -d gen https://x.test/gallery/1", ["/repo/gen"]],
    ["gallery-dl --destination gen --download-archive gen/archive.sqlite https://x.test/gallery/1", ["/repo/gen","/repo/gen/archive.sqlite"]],
    ["gallery-dl -o extractor.gen.value=1 -d gen https://x.test/gallery/1", ["/repo/gen"]],
    ["gallery-dl -I gen/urls.txt -d gen", ["/repo/gen"]],
    ["gh release download -D gen v1.0", ["/repo/gen"]],
    ["gh release download --dir gen --pattern '*.tgz' v1.0", ["/repo/gen"]],
    ["gh release download v1.0", ["/repo"]],
    ["gh -R owner/repo release download -D gen v1.0", ["/repo/gen"]],
    ["gh run download -D gen 123", ["/repo/gen"]],
    ["gh run download -n artifact 123", ["/repo/artifact"]],
    ["gh run download -D gen -n artifact 123", ["/repo/gen"]],
    ["curl https://x.test/f", []],
    ["curl -I https://x.test/f", []],
    ["curl -i https://x.test/f", []],
    ["curl -fsSL https://x.test/f", []],
    ["curl -o - https://x.test/f", []],
    ["curl --output - https://x.test/f", []],
    ["curl -H 'X: gen/f' https://x.test/f", []],
    ["curl -d @gen/body https://x.test/f", []],
    ["curl -T gen/upload https://x.test/f", []],
    ["curl --upload-file gen/upload https://x.test/f", []],
    ["curl -K gen/config https://x.test/f", []],
    ["curl -o gen/f", []],
    ["curl --help", []],
    ["curl --version", []],
    ["curl -h", []],
    ["wget -O - https://x.test/f", []],
    ["wget --spider https://x.test/f", []],
    ["wget -qO- https://x.test/f", []],
    ["wget --help", []],
    ["wget -O gen/f", []],
    ["aria2c --show-files gen/a.torrent", []],
    ["aria2c --dry-run https://x.test/f", []],
    ["aria2c --help", []],
    ["aria2c -v", []],
    ["axel --help", []],
    ["fetch -o - https://x.test/f", []],
    ["http https://x.test/f", []],
    ["http GET https://x.test/f", []],
    ["http POST https://x.test/f name=gen", []],
    ["http --session-read-only gen/session https://x.test/f", []],
    ["http --help", []],
    ["xh https://x.test/f", []],
    ["xh -h", []],
    ["yt-dlp --simulate https://x.test/watch?v=1", []],
    ["yt-dlp --simulate --write-info-json -P gen https://x.test/watch?v=1", []],
    ["yt-dlp -s --write-info-json -P gen https://x.test/watch?v=1", []],
    ["yt-dlp -s https://x.test/watch?v=1", []],
    ["yt-dlp -g https://x.test/watch?v=1", []],
    ["yt-dlp -j https://x.test/watch?v=1", []],
    ["yt-dlp -F https://x.test/watch?v=1", []],
    ["yt-dlp --print title https://x.test/watch?v=1", []],
    ["yt-dlp -o - https://x.test/watch?v=1", []],
    ["yt-dlp --help", []],
    ["gallery-dl -g https://x.test/gallery/1", []],
    ["gallery-dl --simulate https://x.test/gallery/1", []],
    ["gallery-dl -E https://x.test/gallery/1", []],
    ["gallery-dl --help", []],
    ["gh release list", []],
    ["gh release view v1.0", []],
    ["gh run list", []],
    ["gh release download --help", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
