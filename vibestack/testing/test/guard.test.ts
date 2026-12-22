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

describe("shellWrites web crawl, web archive and web extraction tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a web crawl, web archive or web extraction tool writes, and nothing for query, list, show, help, version or neighbouring-family runs", () => {
    expect(shellWrites("httrack https://example.com -O gen/mirror", "/repo")).toEqual(["/repo/gen/mirror"]);
    expect(shellWrites("httrack https://example.com --path=gen/mirror -r3 --depth 3", "/repo")).toEqual(["/repo/gen/mirror"]);
    expect(shellWrites("sudo httrack https://example.com -O gen/mirror", "/repo")).toEqual(["/repo/gen/mirror"]);
    expect(shellWrites("httrack https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("httrack --help", "/repo")).toEqual([]);
    expect(shellWrites("httrack https://example.com -O $MIRROR", "/repo")).toEqual([]);
    expect(shellWrites("instaloader --dirname-pattern=gen/profile profile", "/repo")).toEqual(["/repo/gen/profile"]);
    expect(shellWrites("instaloader --login user --sessionfile gen/session profile", "/repo")).toEqual(["/repo/gen/session"]);
    expect(shellWrites("instaloader --login=user -f gen/session --dirname-pattern gen/profile profile", "/repo")).toEqual(["/repo/gen/session","/repo/gen/profile"]);
    expect(shellWrites("instaloader profile", "/repo")).toEqual([]);
    expect(shellWrites("instaloader --dirname-pattern=$DIR profile", "/repo")).toEqual([]);
    expect(shellWrites("cariddi -s -e -ot gen/results.txt", "/repo")).toEqual(["/repo/gen/results.txt"]);
    expect(shellWrites("cariddi -oh=gen/results.html -md 3 -c 20", "/repo")).toEqual(["/repo/gen/results.html"]);
    expect(shellWrites("cariddi -plain -s -e", "/repo")).toEqual([]);
    expect(shellWrites("cariddi -json -s", "/repo")).toEqual([]);
    expect(shellWrites("cariddi -ot $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("waybackpack https://example.com -d gen/site", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("waybackpack https://example.com --dest-dir gen/site --from-date 20200101 --to-date 20201231", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("waybackpack https://example.com --list", "/repo")).toEqual([]);
    expect(shellWrites("waybackpack https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("wayback_machine_downloader https://example.com -d gen/site -f 20200101 -t 20201231", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("wayback_machine_downloader https://example.com --directory=gen/site --concurrency 4", "/repo")).toEqual(["/repo/gen/site"]);
    expect(shellWrites("wayback_machine_downloader https://example.com --list", "/repo")).toEqual([]);
    expect(shellWrites("scrapy crawl example -o gen/items.json -s LOG_LEVEL=INFO -L INFO", "/repo")).toEqual(["/repo/gen/items.json"]);
    expect(shellWrites("scrapy runspider spider.py -O gen/items.csv", "/repo")).toEqual(["/repo/gen/items.csv"]);
    expect(shellWrites("scrapy startproject gen/project", "/repo")).toEqual(["/repo/gen/project"]);
    expect(shellWrites("scrapy crawl example", "/repo")).toEqual([]);
    expect(shellWrites("scrapy list", "/repo")).toEqual([]);
    expect(shellWrites("scrapy fetch https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("scrapy genspider example example.com", "/repo")).toEqual([]);
    expect(shellWrites("cutycapt --url=https://example.com --out=gen/page.png", "/repo")).toEqual(["/repo/gen/page.png"]);
    expect(shellWrites("cutycapt --url https://example.com --min-width 1200 --out gen/page.png", "/repo")).toEqual(["/repo/gen/page.png"]);
    expect(shellWrites("cutycapt --url=https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("twint -u user --csv -o gen/tweets.csv", "/repo")).toEqual(["/repo/gen/tweets.csv"]);
    expect(shellWrites("twint -s query --json --output=gen/tweets.json -l 100", "/repo")).toEqual(["/repo/gen/tweets.json"]);
    expect(shellWrites("twint -u user", "/repo")).toEqual([]);
    expect(shellWrites("twint -u user -o $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("trafilatura -i urls.txt -o gen/extracted", "/repo")).toEqual(["/repo/gen/extracted"]);
    expect(shellWrites("trafilatura --input-file urls.txt --output-dir gen/extracted --backup-dir gen/html --xml", "/repo")).toEqual(["/repo/gen/extracted","/repo/gen/html"]);
    expect(shellWrites("trafilatura -u https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("trafilatura --list urls.txt", "/repo")).toEqual([]);
    expect(shellWrites("firecrawl scrape https://example.com -o gen/page.md", "/repo")).toEqual(["/repo/gen/page.md"]);
    expect(shellWrites("firecrawl https://example.com --format json -o gen/page.json", "/repo")).toEqual(["/repo/gen/page.json"]);
    expect(shellWrites("npx firecrawl scrape https://example.com -o gen/page.md", "/repo")).toEqual(["/repo/gen/page.md"]);
    expect(shellWrites("firecrawl scrape https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("firecrawl search query", "/repo")).toEqual([]);
    expect(shellWrites("firecrawl scrape https://example.com -o $OUTPUT", "/repo")).toEqual([]);
    expect(shellWrites("crwl crawl -o md -O gen/page.md https://example.com", "/repo")).toEqual(["/repo/gen/page.md"]);
    expect(shellWrites("crwl https://example.com -o markdown --output-file=gen/page.md", "/repo")).toEqual(["/repo/gen/page.md"]);
    expect(shellWrites("crwl https://example.com -o markdown", "/repo")).toEqual([]);
    expect(shellWrites("crwl --example", "/repo")).toEqual([]);
    expect(shellWrites("defuddle parse https://example.com --markdown -o gen/page.md", "/repo")).toEqual(["/repo/gen/page.md"]);
    expect(shellWrites("defuddle parse https://example.com --json --output=gen/page.json", "/repo")).toEqual(["/repo/gen/page.json"]);
    expect(shellWrites("defuddle parse https://example.com --markdown", "/repo")).toEqual([]);
    expect(shellWrites("defuddle parse https://example.com -p title", "/repo")).toEqual([]);
    expect(shellWrites("warcat extract archive.warc.gz --output-dir gen/extracted", "/repo")).toEqual(["/repo/gen/extracted"]);
    expect(shellWrites("warcat list archive.warc.gz", "/repo")).toEqual([]);
    expect(shellWrites("warcat verify archive.warc.gz", "/repo")).toEqual([]);
    expect(shellWrites("tumblr-backup -O gen/blog blog", "/repo")).toEqual(["/repo/gen/blog"]);
    expect(shellWrites("tumblr-backup blog", "/repo")).toEqual(["/repo/blog"]);
    expect(shellWrites("tumblr_backup --outdir=gen/blog blog", "/repo")).toEqual(["/repo/gen/blog"]);
    expect(shellWrites("tumblr-backup -O $OUTDIR blog", "/repo")).toEqual([]);
    expect(shellWrites("sbstck-dl download --url https://example.substack.com -o gen/posts", "/repo")).toEqual(["/repo/gen/posts"]);
    expect(shellWrites("sbstck-dl list --url https://example.substack.com", "/repo")).toEqual([]);
    expect(shellWrites("monolith https://example.com -o gen/page.html", "/repo")).toEqual(["/repo/gen/page.html"]);
    expect(shellWrites("monolith -I -t 30 --output gen/page.html https://example.com", "/repo")).toEqual(["/repo/gen/page.html"]);
    expect(shellWrites("monolith https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("linkchecker -F csv/utf-8/gen/report.csv https://example.com", "/repo")).toEqual(["/repo/gen/report.csv"]);
    expect(shellWrites("linkchecker --file-output=html/utf-8/gen/report.html -o none https://example.com", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("linkchecker https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("linkchecker -o csv https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("linkchecker -F csv https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("nutch crawl urls -dir gen/crawl -depth 3 -topN 1000", "/repo")).toEqual(["/repo/gen/crawl"]);
    expect(shellWrites("nutch crawl urls -depth 3", "/repo")).toEqual([]);
    expect(shellWrites("ia download item --destdir gen/item", "/repo")).toEqual(["/repo/gen/item"]);
    expect(shellWrites("ia download item file.bin --destdir=gen/item --glob *.bin", "/repo")).toEqual(["/repo/gen/item"]);
    expect(shellWrites("ia download item --stdout", "/repo")).toEqual([]);
    expect(shellWrites("ia search query", "/repo")).toEqual([]);
    expect(shellWrites("ia metadata item", "/repo")).toEqual([]);
    expect(shellWrites("warcio recompress archive.warc.gz gen/fixed.warc.gz", "/repo")).toEqual(["/repo/gen/fixed.warc.gz"]);
    expect(shellWrites("warcio index archive.warc.gz", "/repo")).toEqual([]);
    expect(shellWrites("warcio check archive.warc.gz", "/repo")).toEqual([]);
    expect(shellWrites("timeout 60 httrack https://example.com -O gen/mirror", "/repo")).toEqual(["/repo/gen/mirror"]);
    expect(shellWrites("uv run scrapy crawl example -o gen/items.json", "/repo")).toEqual(["/repo/gen/items.json"]);
    expect(shellWrites("firecrawl scrape https://example.com -o gen/page.md > gen/log.txt", "/repo")).toEqual(["/repo/gen/log.txt","/repo/gen/page.md"]);
    expect(shellWrites("monolith https://example.com -o gen/page.html | tee gen/log.txt", "/repo")).toEqual(["/repo/gen/page.html","/repo/gen/log.txt"]);
    expect(shellWrites("httrack https://example.com -O gen/mirror && echo done > gen/done.txt", "/repo")).toEqual(["/repo/gen/mirror","/repo/gen/done.txt"]);
    expect(shellWrites("gallery-dl -d gen/tree https://example.com/album", "/repo")).toEqual([]);
    expect(shellWrites("katana -u https://example.com -o gen/katana.txt", "/repo")).toEqual([]);
    expect(shellWrites("lychee --output gen/links.json README.md", "/repo")).toEqual([]);
    expect(shellWrites("sherlock alice -o gen/sherlock.txt", "/repo")).toEqual([]);
    expect(shellWrites("single-file https://example.com gen/page.html", "/repo")).toEqual([]);
    expect(shellWrites("snscrape --jsonl twitter-user user", "/repo")).toEqual([]);
    expect(shellWrites("rdrview -H https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("mercury-parser https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("ddgr --json query", "/repo")).toEqual([]);
    expect(shellWrites("lynx -dump https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("archivebox add https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("browsertrix-crawler crawl --url https://example.com --collection example", "/repo")).toEqual([]);
    expect(shellWrites("spotdl save query --save-file gen/tracks.spotdl", "/repo")).toEqual([]);
    expect(shellWrites("promptfoo eval --output gen/results.json", "/repo")).toEqual([]);
    expect(shellWrites("marimo export html notebook.py -o gen/notebook.html", "/repo")).toEqual([]);
    expect(shellWrites("chef generate cookbook gen/cookbook", "/repo")).toEqual([]);
    expect(shellWrites("scanimage --format=png --output-file gen/scan.png", "/repo")).toEqual([]);
    expect(shellWrites("adb pull /sdcard/file gen/file", "/repo")).toEqual([]);
    expect(shellWrites("tmux save-buffer gen/buffer.txt", "/repo")).toEqual([]);
    expect(shellWrites("curl -o gen/file https://example.com/file", "/repo")).toEqual([]);
    expect(shellWrites("wget -O gen/file https://example.com/file", "/repo")).toEqual([]);
    expect(shellWrites("yt-dlp -o gen/video.mp4 https://example.com/video", "/repo")).toEqual([]);
  });
});
