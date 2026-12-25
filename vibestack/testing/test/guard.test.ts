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

describe("shellWrites osint-recon", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("sherlock alice -o gen/alice.txt", "/repo")).toEqual(["/repo/gen/alice.txt"]);
    expect(shellWrites("sherlock alice --folderoutput gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("theHarvester -d example.com -b bing -f gen/report", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("sublist3r -d example.com -o gen/subdomains.txt", "/repo")).toEqual(["/repo/gen/subdomains.txt"]);
    expect(shellWrites("zmap -p 443 -o gen/hosts.csv", "/repo")).toEqual(["/repo/gen/hosts.csv"]);
    expect(shellWrites("zmap -p 80 --output-file=gen/hosts.csv", "/repo")).toEqual(["/repo/gen/hosts.csv"]);
    expect(shellWrites("dnsrecon -d example.com --json gen/results.json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("cd gen && sherlock alice -o alice.txt", "/repo")).toEqual(["/repo/gen/alice.txt"]);
    expect(shellWrites("sudo zmap -p 443 -o gen/hosts.csv", "/repo")).toEqual(["/repo/gen/hosts.csv"]);
    expect(shellWrites("sherlock --help", "/repo")).toEqual([]);
    expect(shellWrites("theHarvester -d example.com -b bing", "/repo")).toEqual([]);
    expect(shellWrites("sherlock alice -o -", "/repo")).toEqual([]);
    expect(shellWrites("zmap -p 443 -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("sublist3r -d example.com -o https://example.com/subdomains.txt", "/repo")).toEqual([]);
    expect(shellWrites("dnsrecon -d example.com --json $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
