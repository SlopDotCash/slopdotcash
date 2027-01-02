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

describe("shellWrites fuzzing-mutation", () => {
  it("counts the file a fuzzing or mutation tool writes, and only that file", () => {
    expect(shellWrites("afl-fuzz -i seeds -o gen/findings ./target", "/repo")).toEqual(["/repo/gen/findings"]);
    expect(shellWrites("honggfuzz -i seeds -W gen/workspace -- ./target", "/repo")).toEqual(["/repo/gen/workspace"]);
    expect(shellWrites("radamsa -o gen/mutated seed.bin", "/repo")).toEqual(["/repo/gen/mutated"]);
    expect(shellWrites("wfuzz -f gen/report,json -z file,words.txt https://example.com/FUZZ", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("ffuf -u https://example.com/FUZZ -w words.txt -o gen/found.json", "/repo")).toEqual(["/repo/gen/found.json"]);
    expect(shellWrites("sqlmap -u https://example.com/item?id=1 --output-dir gen/sqlmap", "/repo")).toEqual(["/repo/gen/sqlmap"]);
    expect(shellWrites("dalfox url https://example.com --output gen/findings.txt", "/repo")).toEqual(["/repo/gen/findings.txt"]);
    expect(shellWrites("nikto -h example.com -o gen/report.html", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("wapiti -u https://example.com -o gen/report", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("skipfish -o gen/report https://example.com", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("arachni https://example.com --report-save-path gen/report.afr", "/repo")).toEqual(["/repo/gen/report.afr"]);
    expect(shellWrites("zap-baseline.py -t https://example.com -r gen/report.html", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("jazzer --cp=classes -artifact_prefix=gen/ com.example.Fuzz", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pitest --reportDir gen/pitest", "/repo")).toEqual(["/repo/gen/pitest"]);
    expect(shellWrites("cd gen && afl-fuzz -i ../seeds -o findings ../target", "/repo")).toEqual(["/repo/gen/findings"]);
    expect(shellWrites("sudo radamsa -o gen/mutated seed.bin", "/repo")).toEqual(["/repo/gen/mutated"]);
    expect(shellWrites("afl-fuzz -i seeds ./target", "/repo")).toEqual([]);
    expect(shellWrites("ffuf -u https://example.com/FUZZ -w words.txt", "/repo")).toEqual([]);
    expect(shellWrites("afl-fuzz -o -", "/repo")).toEqual([]);
    expect(shellWrites("afl-fuzz -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("afl-fuzz -o https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("afl-fuzz -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("afl-fuzz --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
