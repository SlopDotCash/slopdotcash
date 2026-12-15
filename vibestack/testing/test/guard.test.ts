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

describe("shellWrites zip", () => {
  it("counts the archive a zip command creates, with .zip added to a dotless name", () => {
    expect(shellWrites("zip spec/lock.json in.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("zip -r gen/bundle src", "/repo")).toEqual(["/repo/gen/bundle.zip"]);
    expect(shellWrites("zip .hidden in.txt", "/repo")).toEqual(["/repo/.hidden"]);
    expect(shellWrites("cd spec && zip lock.json ../in.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("sudo zip -b /tmp -P secret -9 spec/lock.json in.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
  });

  it("counts the --out archive and the logfile instead of the input archive", () => {
    expect(shellWrites("zip old.zip in.txt --out spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("zip old.zip in.txt -O outarch", "/repo")).toEqual(["/repo/outarch.zip"]);
    expect(shellWrites("zip --ou spec/lock.json old.zip in.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("zip -lf spec/lock.json a.zip in.txt", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/a.zip"]);
    expect(shellWrites("zip -F old.zip --out spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
  });

  it("counts an archive acted on with no input files, and reads -x lists as patterns", () => {
    expect(shellWrites("zip -z spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("zip -o spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("zip spec/lock.json -@", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("zip -x '*.md' @ spec/lock.json in.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("zip spec/lock.json -x '*.md' in.txt", "/repo")).toEqual([]);
  });

  it("does not count streaming, showing, testing or rejected zip commands", () => {
    expect(shellWrites("zip - in.txt", "/repo")).toEqual([]);
    expect(shellWrites("zip", "/repo")).toEqual([]);
    expect(shellWrites("zip spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("zip -T spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("zip -sf a.zip in.txt", "/repo")).toEqual([]);
    expect(shellWrites("zip old.zip in.txt --out -", "/repo")).toEqual([]);
    expect(shellWrites("zip --bogus spec/lock.json in.txt", "/repo")).toEqual([]);
    expect(shellWrites("zip -- spec/lock.json in.txt", "/repo")).toEqual([]);
    expect(shellWrites("zip -F spec/lock.json", "/repo")).toEqual([]);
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
