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

describe("shellWrites web crawl, web archive or web extraction tools", () => {
  it("counts the file a web crawl, web archive or web extraction tool writes", () => {
    expect(shellWrites("scrapy crawl quotes -o gen/quotes.json", "/repo")).toEqual(["/repo/gen/quotes.json"]);
    expect(shellWrites("scrapy runspider spider.py -O gen/items.csv", "/repo")).toEqual(["/repo/gen/items.csv"]);
    expect(shellWrites("scrapy startproject gen/myspider", "/repo")).toEqual(["/repo/gen/myspider"]);
    expect(shellWrites("gallery-dl -d gen/downloads https://example.com/gallery", "/repo")).toEqual(["/repo/gen/downloads"]);
    expect(shellWrites("gallery-dl --download-archive gen/archive.sqlite https://example.com/gallery", "/repo")).toEqual(["/repo/gen/archive.sqlite"]);
    expect(shellWrites("instaloader --dirname-pattern=gen/{profile} nasa", "/repo")).toEqual(["/repo/gen/{profile}"]);
    expect(shellWrites("monolith https://example.com -o gen/page.html", "/repo")).toEqual(["/repo/gen/page.html"]);
    expect(shellWrites("single-file https://example.com gen/page.html", "/repo")).toEqual(["/repo/gen/page.html"]);
    expect(shellWrites("trafilatura -u https://example.com/article --output-dir gen/articles", "/repo")).toEqual(["/repo/gen/articles"]);
    expect(shellWrites("katana -u https://example.com -o gen/urls.txt", "/repo")).toEqual(["/repo/gen/urls.txt"]);
    expect(shellWrites("waybackpack https://example.com -d gen/archive", "/repo")).toEqual(["/repo/gen/archive"]);
    expect(shellWrites("archivebox init gen/archive", "/repo")).toEqual(["/repo/gen/archive"]);
    expect(shellWrites("gau --o gen/urls.txt example.com", "/repo")).toEqual(["/repo/gen/urls.txt"]);
    expect(shellWrites("twint -u nasa -o gen/tweets.csv --csv", "/repo")).toEqual(["/repo/gen/tweets.csv"]);
    expect(shellWrites("sudo scrapy crawl quotes -o gen/quotes.json", "/repo")).toEqual(["/repo/gen/quotes.json"]);
    expect(shellWrites("cd gen && monolith https://example.com -o page.html", "/repo")).toEqual(["/repo/gen/page.html"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("scrapy crawl quotes", "/repo")).toEqual([]);
    expect(shellWrites("scrapy list", "/repo")).toEqual([]);
    expect(shellWrites("gallery-dl --simulate https://example.com/gallery", "/repo")).toEqual([]);
    expect(shellWrites("monolith https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("single-file https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("katana -u https://example.com", "/repo")).toEqual([]);
  });
});
