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

describe("shellWrites permission commands", () => {
  it("counts the files chmod, chown and chgrp change", () => {
    expect(shellWrites("chmod 755 gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chmod u+x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chmod -x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chmod -x -w gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chmod -Rv 755 gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chmod --rec --verb 755 gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chmod --reference=src/f gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chmod --reference src/f gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chmod 755 gen/f -v", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chmod -- -x gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chmod a+rX gen/f other/f", "/repo")).toEqual(["/repo/gen/f", "/repo/other/f"]);
    expect(shellWrites("chown root gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chown root:root gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chown :root gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chown --from=root --reference=src/f gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chown -h root gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chgrp root gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("chgrp --reference=src/f gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("sudo chmod 755 gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("cd spec && chmod 755 lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
  });
  it("does not count a permission command that changes nothing", () => {
    for (const command of [
      "chmod --help gen/f",
      "chmod 755 gen/f --help",
      "chmod --version gen/f",
      "chmod bogus gen/f",
      "chmod 888 gen/f",
      "chmod --bogus 755 gen/f",
      "chmod 755",
      "chmod gen/f 755",
      "chmod --reference= gen/f",
      "chmod --reference=src/f -x gen/f",
      "chown --help gen/f",
      "chown --no- root gen/f",
      "chown root",
      "chgrp --bogus root gen/f",
    ]) {
      expect(shellWrites(command, "/repo")).toEqual([]);
    }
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
