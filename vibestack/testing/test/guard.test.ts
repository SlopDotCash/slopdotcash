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

describe("shellWrites web-crawl", () => {
  it("counts the file a web crawl, web archive or web extraction tool writes, and only that file", () => {
    expect(shellWrites("scrapy crawl spider -o gen/items.json", "/repo")).toEqual(["/repo/gen/items.json"]);
    expect(shellWrites("scrapy crawl spider -O gen/items.csv", "/repo")).toEqual(["/repo/gen/items.csv"]);
    expect(shellWrites("httrack https://example.com -O gen/mirror", "/repo")).toEqual(["/repo/gen/mirror"]);
    expect(shellWrites("katana -u https://example.com -o gen/urls.txt", "/repo")).toEqual(["/repo/gen/urls.txt"]);
    expect(shellWrites("waybackpack example.com -d gen/archive", "/repo")).toEqual(["/repo/gen/archive"]);
    expect(shellWrites("monolith https://example.com -o gen/page.html", "/repo")).toEqual(["/repo/gen/page.html"]);
    expect(shellWrites("single-file https://example.com gen/page.html", "/repo")).toEqual(["/repo/gen/page.html"]);
    expect(shellWrites("gospider -s https://example.com -o gen/crawl", "/repo")).toEqual(["/repo/gen/crawl"]);
    expect(shellWrites("dirsearch -u https://example.com --output gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("gobuster dir -u https://example.com -w words.txt -o gen/found.txt", "/repo")).toEqual(["/repo/gen/found.txt"]);
    expect(shellWrites("feroxbuster -u https://example.com -o gen/found.txt", "/repo")).toEqual(["/repo/gen/found.txt"]);
    expect(shellWrites("nuclei -u https://example.com -o gen/findings.txt", "/repo")).toEqual(["/repo/gen/findings.txt"]);
    expect(shellWrites("subfinder -d example.com -o gen/subs.txt", "/repo")).toEqual(["/repo/gen/subs.txt"]);
    expect(shellWrites("amass enum -d example.com -o gen/subs.txt", "/repo")).toEqual(["/repo/gen/subs.txt"]);
    expect(shellWrites("theHarvester -d example.com -f gen/report", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("cutycapt --url=https://example.com --out=gen/shot.png", "/repo")).toEqual(["/repo/gen/shot.png"]);
    expect(shellWrites("google-chrome --headless --screenshot=gen/shot.png https://example.com", "/repo")).toEqual(["/repo/gen/shot.png"]);
    expect(shellWrites("chromium --headless --print-to-pdf=gen/page.pdf https://example.com", "/repo")).toEqual(["/repo/gen/page.pdf"]);
    expect(shellWrites("playwright screenshot https://example.com gen/shot.png", "/repo")).toEqual(["/repo/gen/shot.png"]);
    expect(shellWrites("cd gen && scrapy crawl spider -o items.json", "/repo")).toEqual(["/repo/gen/items.json"]);
    expect(shellWrites("katana -u https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("scrapy list", "/repo")).toEqual([]);
    expect(shellWrites("scrapy -o -", "/repo")).toEqual([]);
    expect(shellWrites("scrapy -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("scrapy -o https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("scrapy -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("scrapy --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
