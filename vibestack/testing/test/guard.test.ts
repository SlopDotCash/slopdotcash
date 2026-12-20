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

describe("archivers", () => {
  it("counts where tar extraction lands, and the archive tar creation writes", () => {
    expect(shellWrites("tar xf a.tar -C gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tar xzf a.tgz -C gen f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("tar --extract --file=a.tar --directory=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tar cf gen/a.tar src", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("tar -czf gen/a.tgz src", "/repo")).toEqual(["/repo/gen/a.tgz"]);
    expect(shellWrites("tar rf gen/a.tar src/f.ts", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("tar cf src/a.tar -g gen/snapshot src", "/repo")).toEqual(["/repo/gen/snapshot", "/repo/src/a.tar"]);
  });

  it("does not count tar listing, stdout or exclusion values as writes", () => {
    expect(shellWrites("tar tf gen/a.tar", "/repo")).toEqual([]);
    expect(shellWrites("tar cf - src", "/repo")).toEqual([]);
    expect(shellWrites("tar xOf a.tar gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("tar --exclude=gen/f.ts -cf src/a.tar src", "/repo")).toEqual(["/repo/src/a.tar"]);
    expect(shellWrites("tar cf src/a.tar gen/f.ts", "/repo")).toEqual(["/repo/src/a.tar"]);
  });

  it("counts unzip and zip destinations and archives, not their read forms", () => {
    expect(shellWrites("unzip a.zip -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("unzip a.zip gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("unzip -j a.zip sub/f.ts -d gen", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("unzip -l gen/a.zip", "/repo")).toEqual([]);
    expect(shellWrites("unzip -p a.zip gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("unzip -P gen/f.ts a.zip -d src", "/repo")).toEqual(["/repo/src"]);
    expect(shellWrites("zip -r gen/a.zip src", "/repo")).toEqual(["/repo/gen/a.zip"]);
    expect(shellWrites("zip -d gen/a.zip member", "/repo")).toEqual(["/repo/gen/a.zip"]);
    expect(shellWrites("zip -T gen/a.zip", "/repo")).toEqual([]);
    expect(shellWrites("zip src/a.zip -x gen/f.ts", "/repo")).toEqual(["/repo/src/a.zip"]);
  });

  it("counts 7z and rar extraction destinations and the archives they write", () => {
    expect(shellWrites("7z x a.7z -ogen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("7z e a.7z -ogen sub/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("7z a gen/a.7z src", "/repo")).toEqual(["/repo/gen/a.7z"]);
    expect(shellWrites("7z t gen/a.7z", "/repo")).toEqual([]);
    expect(shellWrites("7z x -so a.7z gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("unrar x a.rar gen/", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("rar a gen/a.rar src", "/repo")).toEqual(["/repo/gen/a.rar"]);
    expect(shellWrites("unrar l gen/a.rar", "/repo")).toEqual([]);
  });

  it("counts jar, cpio and ar writes by their mode", () => {
    expect(shellWrites("jar xf a.jar gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("jar cf gen/a.jar src", "/repo")).toEqual(["/repo/gen/a.jar"]);
    expect(shellWrites("jar tf gen/a.jar", "/repo")).toEqual([]);
    expect(shellWrites("cpio -id -I a.cpio -D gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cpio -o -O gen/a.cpio", "/repo")).toEqual(["/repo/gen/a.cpio"]);
    expect(shellWrites("cpio -it -I gen/a.cpio", "/repo")).toEqual([]);
    expect(shellWrites("ar x lib.a gen/f.o", "/repo")).toEqual(["/repo/gen/f.o"]);
    expect(shellWrites("ar rcs gen/lib.a src/f.o", "/repo")).toEqual(["/repo/gen/lib.a"]);
    expect(shellWrites("ar t gen/lib.a", "/repo")).toEqual([]);
  });

  it("counts cabextract, unar, dpkg-deb and pax writes, not their read forms", () => {
    expect(shellWrites("cabextract -d gen a.cab", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cabextract -l gen/a.cab", "/repo")).toEqual([]);
    expect(shellWrites("unar -o gen a.zip", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("unar a.zip", "/repo")).toEqual(["/repo/a"]);
    expect(shellWrites("lsar gen/a.zip", "/repo")).toEqual([]);
    expect(shellWrites("dpkg-deb -x a.deb gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("dpkg-deb -b src gen/a.deb", "/repo")).toEqual(["/repo/gen/a.deb"]);
    expect(shellWrites("dpkg-deb -c gen/a.deb", "/repo")).toEqual([]);
    expect(shellWrites("pax -w -f gen/a.tar src", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("pax -f gen/a.tar", "/repo")).toEqual([]);
  });

  it("does not let boolean or optional-argument tar options swallow the mode", () => {
    expect(shellWrites("tar --hard-dereference -cf gen/a.tar src", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("tar --totals -cf gen/a.tar src", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("tar --totals=SIGUSR1 -cf gen/a.tar src", "/repo")).toEqual(["/repo/gen/a.tar"]);
    expect(shellWrites("tar --occurrence -xf a.tar -C gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tar --occurrence=2 -xf a.tar -C gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("tar -W -cf gen/a.tar src", "/repo")).toEqual(["/repo/gen/a.tar"]);
    // Required-argument options still consume their value, attached or separate.
    expect(shellWrites("tar --exclude gen/f.ts -cf src/a.tar src", "/repo")).toEqual(["/repo/src/a.tar"]);
    expect(shellWrites("tar --sort name -cf gen/a.tar src", "/repo")).toEqual(["/repo/gen/a.tar"]);
  });

  it("records where zipsplit parts land, without breaking zip's own letters", () => {
    expect(shellWrites("zipsplit -p gen/part a.zip", "/repo")).toEqual(["/repo/gen/part"]);
    expect(shellWrites("zipsplit -pgen/part a.zip", "/repo")).toEqual(["/repo/gen/part"]);
    expect(shellWrites("zipsplit -b gen a.zip", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zipsplit -s -b gen a.zip", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("zipsplit -n 100k -r 10 -p gen/part a.zip", "/repo")).toEqual(["/repo/gen/part"]);
    expect(shellWrites("zipsplit -t a.zip", "/repo")).toEqual([]);
    expect(shellWrites("zipsplit a.zip", "/repo")).toEqual(["/repo"]);
    // For zip itself `-p` is boolean and `-t`/`-s` take values; `-O` names the output wherever it sits.
    expect(shellWrites("zip -p gen/a.zip src", "/repo")).toEqual(["/repo/gen/a.zip"]);
    expect(shellWrites("zip -t 01012026 gen/a.zip src", "/repo")).toEqual(["/repo/gen/a.zip"]);
    expect(shellWrites("zip -s 10m gen/a.zip src", "/repo")).toEqual(["/repo/gen/a.zip"]);
    expect(shellWrites("zip src/a.zip -O gen/out.zip src", "/repo")).toEqual(["/repo/gen/out.zip"]);
    expect(shellWrites("zipcloak src/a.zip -O gen/out.zip", "/repo")).toEqual(["/repo/gen/out.zip"]);
  });

  it("resolves extraction destinations after cd and wrappers", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    // /repo has no project markers here, so decide() allows; shellWrites above carries the paths it judges.
    expect(kind("unzip a.zip -d src")).toBe("allow");
    expect(shellWrites("cd gen && unzip ../a.zip", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sudo tar xf a.tar -C test/traces", "/repo")).toEqual(["/repo/test/traces"]);
  });
});
