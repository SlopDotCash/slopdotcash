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

describe("shellWrites archives", () => {
  it("counts tar extraction members under -C as writes", () => {
    expect(shellWrites("tar -xf /tmp/a.tar spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("tar xf /tmp/a.tar -C spec lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("tar --extract --file=/tmp/a.tar --directory=spec lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("tar -xvf a.tar -C spec lock.json -C ../other x.txt", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/other/x.txt"]);
    expect(shellWrites("tar -xf a.tar --strip-components=1 pkg/spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("tar -xf /tmp/a.tar -C gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("counts the archive a creating tar writes", () => {
    expect(shellWrites("tar -cf spec/lock.json src", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("tar -rf spec/lock.json src", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("tar -cf - src > out.tar", "/repo")).toEqual(["/repo/out.tar"]);
  });

  it("counts unzip extraction members as writes", () => {
    expect(shellWrites("unzip -o /tmp/a.zip spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("unzip -o /tmp/a.zip -d spec lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("unzip -o /tmp/a.zip -x keep.txt -d spec lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("unzip -oj a.zip spec/lock.json -d gen", "/repo")).toEqual(["/repo/gen/lock.json"]);
    expect(shellWrites("unzip -o a.zip SPEC/LOCK.JSON -L", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("unzip -o /tmp/a.zip -d gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count listing or piping archives as writes", () => {
    expect(shellWrites("tar -tf a.tar", "/repo")).toEqual([]);
    expect(shellWrites("tar -df a.tar", "/repo")).toEqual([]);
    expect(shellWrites("tar -xf a.tar -O", "/repo")).toEqual([]);
    expect(shellWrites("unzip -l a.zip", "/repo")).toEqual([]);
    expect(shellWrites("unzip -p a.zip", "/repo")).toEqual([]);
    expect(shellWrites("unzip -t a.zip", "/repo")).toEqual([]);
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
