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

describe("shellWrites scanning or OCR tools", () => {
  it("counts the file a scanning or OCR tool writes", () => {
    expect(shellWrites("tesseract scan.png gen/scan", "/repo")).toEqual(["/repo/gen/scan.txt"]);
    expect(shellWrites("tesseract -l eng scan.png gen/scan.txt", "/repo")).toEqual(["/repo/gen/scan.txt"]);
    expect(shellWrites("ocrmypdf scan.pdf gen/searchable.pdf", "/repo")).toEqual(["/repo/gen/searchable.pdf"]);
    expect(shellWrites("ocrmypdf --sidecar gen/sidecar.txt scan.pdf gen/searchable.pdf", "/repo")).toEqual(["/repo/gen/searchable.pdf", "/repo/gen/sidecar.txt"]);
    expect(shellWrites("scanimage --output-file gen/scan.png --format=png", "/repo")).toEqual(["/repo/gen/scan.png"]);
    expect(shellWrites("scanimage --batch=gen/page-%d.png --format=png", "/repo")).toEqual(["/repo/gen/page-%d.png"]);
    expect(shellWrites("nmap -sV -oN gen/scan.txt example.com", "/repo")).toEqual(["/repo/gen/scan.txt"]);
    expect(shellWrites("nmap -oA gen/scan example.com", "/repo")).toEqual(["/repo/gen/scan"]);
    expect(shellWrites("masscan 10.0.0.0/8 -p80 -oJ gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("zmap -p 80 -o gen/results.csv", "/repo")).toEqual(["/repo/gen/results.csv"]);
    expect(shellWrites("nikto -h https://example.com -o gen/nikto.html", "/repo")).toEqual(["/repo/gen/nikto.html"]);
    expect(shellWrites("gobuster dir -u https://example.com -w wordlist.txt -o gen/results.txt", "/repo")).toEqual(["/repo/gen/results.txt"]);
    expect(shellWrites("feroxbuster -u https://example.com -o gen/results.txt", "/repo")).toEqual(["/repo/gen/results.txt"]);
    expect(shellWrites("nuclei -u https://example.com -o gen/results.txt", "/repo")).toEqual(["/repo/gen/results.txt"]);
    expect(shellWrites("nuclei -l targets.txt -je gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("subfinder -d example.com -o gen/subdomains.txt", "/repo")).toEqual(["/repo/gen/subdomains.txt"]);
    expect(shellWrites("httpx -l hosts.txt -o gen/results.txt", "/repo")).toEqual(["/repo/gen/results.txt"]);
    expect(shellWrites("whatweb --log-json=gen/whatweb.json https://example.com", "/repo")).toEqual(["/repo/gen/whatweb.json"]);
    expect(shellWrites("sudo nmap -oX gen/scan.xml example.com", "/repo")).toEqual(["/repo/gen/scan.xml"]);
    expect(shellWrites("cd gen && tesseract scan.png scan", "/repo")).toEqual(["/repo/gen/scan.txt"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("nmap -sV example.com", "/repo")).toEqual([]);
    expect(shellWrites("tesseract scan.png stdout", "/repo")).toEqual([]);
    expect(shellWrites("ocrmypdf --help", "/repo")).toEqual([]);
    expect(shellWrites("nuclei -u https://example.com", "/repo")).toEqual([]);
    expect(shellWrites("gobuster dir -u https://example.com -w wordlist.txt", "/repo")).toEqual([]);
    expect(shellWrites("scanimage -L", "/repo")).toEqual([]);
  });
});
