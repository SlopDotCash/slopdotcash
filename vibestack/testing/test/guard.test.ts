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

describe("shellWrites gpg", () => {
  it("counts the file named by every gpg output form", () => {
    expect(shellWrites("gpg --symmetric -o spec/lock.json in.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("gpg --output=spec/lock.json --decrypt in.txt.gpg", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("gpg -ospec/lock.json -c in.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("gpg -aco spec/lock.json in.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("gpg --export -o spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("gpg --symmetric -o spec/lock.json -o other in.txt", "/repo")).toEqual(["/repo/other"]);
  });

  it("counts the file gpg derives from its operand", () => {
    expect(shellWrites("gpg --symmetric spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json.gpg"]);
    expect(shellWrites("gpg --armor --encrypt -r a@b spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json.asc"]);
    expect(shellWrites("gpg --detach-sign spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json.sig"]);
    expect(shellWrites("gpg --clearsign spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json.asc"]);
    expect(shellWrites("gpg --encrypt-files -r a@b spec/a gen/b", "/repo")).toEqual(["/repo/spec/a.gpg", "/repo/gen/b.gpg"]);
    expect(shellWrites("gpg --decrypt-files spec/lock.json.gpg gen/x.asc", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/gen/x"]);
    expect(shellWrites("cd spec && gpg -c lock.json", "/repo")).toEqual(["/repo/spec/lock.json.gpg"]);
  });

  it("does not count gpg commands that write no file", () => {
    expect(shellWrites("gpg --list-keys -o spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("gpg --verify -o spec/lock.json in.txt.sig in.txt", "/repo")).toEqual([]);
    expect(shellWrites("gpg --version -o spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("gpg --symmetric -o - in.txt", "/repo")).toEqual([]);
    expect(shellWrites("gpg --decrypt in.txt.gpg", "/repo")).toEqual([]);
    expect(shellWrites("gpg --decrypt-files spec/plain", "/repo")).toEqual([]);
    expect(shellWrites("gpg -n --symmetric spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("gpg --encrypt-files -o spec/lock.json spec/a", "/repo")).toEqual([]);
    expect(shellWrites("gpg --symmetric --passphrase spec/lock.json in.txt", "/repo")).toEqual(["/repo/in.txt.gpg"]);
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
