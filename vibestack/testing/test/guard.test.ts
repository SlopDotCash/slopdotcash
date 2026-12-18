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

describe("shellWrites age", () => {
  it("counts the file an age run writes", () => {
    expect(shellWrites("age -r age1recipient -o gen/secret.txt.age secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.age"]);
    expect(shellWrites("age --output=gen/secret.txt.age -R recipients.txt secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.age"]);
    expect(shellWrites("age -p -a -o gen/secret.txt.age secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.age"]);
    expect(shellWrites("age --encrypt --passphrase --armor --output=gen/secret.txt.age secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.age"]);
    expect(shellWrites("age -d -i key.txt -o gen/secret.txt secret.txt.age", "/repo")).toEqual(["/repo/gen/secret.txt"]);
    expect(shellWrites("age -e -i key.txt -o gen/secret.txt.age secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.age"]);
    expect(shellWrites("age -e -j yubikey -o gen/secret.txt.age secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.age"]);
    expect(shellWrites("age -r age1recipient -o gen/first.age -o gen/second.age secret.txt", "/repo")).toEqual(["/repo/gen/second.age"]);
    expect(shellWrites("npx age -r age1recipient -o gen/secret.txt.age secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.age"]);
    expect(shellWrites("pnpm exec age -r age1recipient -o gen/secret.txt.age secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.age"]);
    expect(shellWrites("/usr/bin/age -r age1recipient -o gen/secret.txt.age secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.age"]);
    expect(shellWrites("cd gen && age -r age1recipient -o secret.txt.age ../secret.txt", "/repo")).toEqual(["/repo/gen/secret.txt.age"]);
  });
  it("does not count age runs that write no file", () => {
    expect(shellWrites("age -r age1recipient secret.txt", "/repo")).toEqual([]);
    expect(shellWrites("age -r age1recipient -o - secret.txt", "/repo")).toEqual([]);
    expect(shellWrites("age -r age1recipient -o /dev/null secret.txt", "/repo")).toEqual([]);
    expect(shellWrites("age --version -r age1recipient -o gen/secret.txt.age secret.txt", "/repo")).toEqual([]);
    expect(shellWrites("age --bogus -r age1recipient -o gen/secret.txt.age secret.txt", "/repo")).toEqual([]);
    expect(shellWrites("age -r age1recipient secret.txt -o", "/repo")).toEqual([]);
    expect(shellWrites("age -o gen/secret.txt.age secret.txt", "/repo")).toEqual([]);
    expect(shellWrites("age -i key.txt -o gen/secret.txt.age secret.txt", "/repo")).toEqual([]);
    expect(shellWrites("age -p -r age1recipient -o gen/secret.txt.age secret.txt", "/repo")).toEqual([]);
    expect(shellWrites("age -d -r age1recipient -o gen/secret.txt secret.txt.age", "/repo")).toEqual([]);
    expect(shellWrites("age -r age1recipient -o gen/secret.txt.age one.txt two.txt", "/repo")).toEqual([]);
    expect(shellWrites("age -R - -o gen/secret.txt.age", "/repo")).toEqual([]);
    expect(shellWrites("age -r age1recipient --output gen/secret.txt.age secret.txt", "/repo")).toEqual([]);
    expect(shellWrites("age -r age1recipient -ogen/secret.txt.age secret.txt", "/repo")).toEqual([]);
    expect(shellWrites("echo age -r age1recipient -o gen/secret.txt.age secret.txt", "/repo")).toEqual([]);
  });
});
