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

describe("shellWrites fuzzing or mutation tools", () => {
  it("counts the file a fuzzing or mutation tool writes", () => {
    expect(shellWrites("afl-fuzz -i seeds -o gen/findings -- ./target", "/repo")).toEqual(["/repo/gen/findings"]);
    expect(shellWrites("afl-cmin -i corpus -o gen/minimized -- ./target", "/repo")).toEqual(["/repo/gen/minimized"]);
    expect(shellWrites("afl-tmin -i crash -o gen/minimized-crash -- ./target", "/repo")).toEqual(["/repo/gen/minimized-crash"]);
    expect(shellWrites("afl-showmap -o gen/showmap.txt -- ./target input", "/repo")).toEqual(["/repo/gen/showmap.txt"]);
    expect(shellWrites("radamsa -o gen/mutated.bin sample.bin", "/repo")).toEqual(["/repo/gen/mutated.bin"]);
    expect(shellWrites("honggfuzz -i corpus -W gen/workspace -- ./target", "/repo")).toEqual(["/repo/gen/workspace"]);
    expect(shellWrites("wfuzz -f gen/results.json,json -z file,wordlist.txt https://example.com/FUZZ", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("ffuf -u https://example.com/FUZZ -w wordlist.txt -o gen/results.json -of json", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("hashcat -m 0 -a 0 -o gen/cracked.txt hashes.txt wordlist.txt", "/repo")).toEqual(["/repo/gen/cracked.txt"]);
    expect(shellWrites("john --pot=gen/john.pot --wordlist=wordlist.txt hashes.txt", "/repo")).toEqual(["/repo/gen/john.pot"]);
    expect(shellWrites("hydra -l admin -P passwords.txt -o gen/found.txt ssh://example.com", "/repo")).toEqual(["/repo/gen/found.txt"]);
    expect(shellWrites("medusa -h example.com -u admin -P passwords.txt -O gen/medusa.log -M ssh", "/repo")).toEqual(["/repo/gen/medusa.log"]);
    expect(shellWrites("cargo fuzz run target -- -artifact_prefix=gen/artifacts/", "/repo")).toEqual(["/repo/gen/artifacts"]);
    expect(shellWrites("sudo afl-fuzz -i seeds -o gen/findings -- ./target", "/repo")).toEqual(["/repo/gen/findings"]);
    expect(shellWrites("cd gen && radamsa -o mutated.bin sample.bin", "/repo")).toEqual(["/repo/gen/mutated.bin"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("afl-fuzz --help", "/repo")).toEqual([]);
    expect(shellWrites("radamsa sample.bin", "/repo")).toEqual([]);
    expect(shellWrites("hashcat --show hashes.txt", "/repo")).toEqual([]);
    expect(shellWrites("ffuf -u https://example.com/FUZZ -w wordlist.txt", "/repo")).toEqual([]);
    expect(shellWrites("john --wordlist=wordlist.txt hashes.txt", "/repo")).toEqual([]);
    expect(shellWrites("hydra -l admin -P passwords.txt ssh://example.com", "/repo")).toEqual([]);
  });
});
