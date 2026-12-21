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

// Option spellings follow the tools' own documentation: cp/mv/install/ln
// writing at the destination operand or inside -t's directory
// (https://man7.org/linux/man-pages/man1/cp.1.html,
// https://man7.org/linux/man-pages/man1/install.1.html,
// https://man7.org/linux/man-pages/man1/ln.1.html), dd naming its output
// with of= (https://man7.org/linux/man-pages/man1/dd.1.html), rsync's
// trailing slash deciding whether the destination holds the source's name,
// and -n writing nothing (https://man7.org/linux/man-pages/man1/rsync.1.html),
// split/csplit prefixing their first chunk
// (https://man7.org/linux/man-pages/man1/split.1.html), sort and iconv
// naming an output with -o (https://man7.org/linux/man-pages/man1/sort.1.html,
// https://man7.org/linux/man-pages/man1/iconv.1.html), and xxd's -o naming a
// display offset while its second operand is the output
// (https://manpages.debian.org/bookworm/xxd/xxd.1.en.html).
describe("shellWrites file-operation tools", () => {
  it("counts the file a file-operation tool writes", () => {
    const cases: [string, string[]][] = [
    ["cp gen/a gen/b", ["/repo/gen/b"]],
    ["cp -r gen/src gen/dst", ["/repo/gen/dst"]],
    ["cp gen/a gen/b gen/dir/", ["/repo/gen/dir/a", "/repo/gen/dir/b"]],
    ["cp gen/a gen/dir/", ["/repo/gen/dir/a"]],
    ["cp -t gen/dir gen/a gen/b", ["/repo/gen/dir/a", "/repo/gen/dir/b"]],
    ["cp --target-directory=gen/dir gen/a", ["/repo/gen/dir/a"]],
    ["cp --parents src/a gen/dest/", ["/repo/gen/dest/src/a"]],
    ["cp -b gen/a gen/b", ["/repo/gen/b", "/repo/gen/b~"]],
    ["cp --backup=numbered -S .bak gen/a gen/b", ["/repo/gen/b", "/repo/gen/b.bak"]],
    ["cp --reflink=always gen/a gen/b", ["/repo/gen/b"]],
    ["cp --preserve=mode,timestamps gen/a gen/b", ["/repo/gen/b"]],
    ["cp -T gen/a gen/b", ["/repo/gen/b"]],
    ["cp -- gen/a gen/b", ["/repo/gen/b"]],
    ["cp -- --help gen/b", ["/repo/gen/b"]],
    ["cp -t --help gen/a", ["/repo/--help/a"]],
    ["cp gen/a gen/constructor", ["/repo/gen/constructor"]],
    ["cp --constructor gen/a gen/b", ["/repo/gen/b"]],
    ["cp --help", []],
    ["cp --version", []],
    ["mv gen/a gen/b", ["/repo/gen/b"]],
    ["mv gen/a gen/b gen/dir/", ["/repo/gen/dir/a", "/repo/gen/dir/b"]],
    ["mv -t gen/dir gen/a", ["/repo/gen/dir/a"]],
    ["mv -b -S .old gen/a gen/b", ["/repo/gen/b", "/repo/gen/b.old"]],
    ["mv -n gen/a gen/b", ["/repo/gen/b"]],
    ["install -m 755 gen/tool gen/bin/tool", ["/repo/gen/bin/tool"]],
    ["install -d gen/a gen/b", ["/repo/gen/a", "/repo/gen/b"]],
    ["install -D gen/tool gen/bin/tool", ["/repo/gen/bin/tool"]],
    ["install -t gen/bin gen/tool gen/other", ["/repo/gen/bin/tool", "/repo/gen/bin/other"]],
    ["install -o root -g wheel -m 644 gen/a gen/b", ["/repo/gen/b"]],
    ["ln -s gen/target gen/link", ["/repo/gen/link"]],
    ["ln gen/a gen/b", ["/repo/gen/b"]],
    ["ln gen/a gen/b gen/dir/", ["/repo/gen/dir/a", "/repo/gen/dir/b"]],
    ["ln -s ../gen/target", ["/repo/target"]],
    ["ln -t gen/dir gen/a gen/b", ["/repo/gen/dir/a", "/repo/gen/dir/b"]],
    ["ln --relative -s gen/a gen/b", ["/repo/gen/b"]],
    ["link gen/a gen/b", ["/repo/gen/b"]],
    ["ditto gen/src gen/dst", ["/repo/gen/dst"]],
    ["touch gen/new", ["/repo/gen/new"]],
    ["touch gen/a gen/b", ["/repo/gen/a", "/repo/gen/b"]],
    ["touch -d 2026-01-01 gen/x", ["/repo/gen/x"]],
    ["touch -r gen/ref gen/x", ["/repo/gen/x"]],
    ["touch -t 202601010000 gen/x", ["/repo/gen/x"]],
    ["touch -c gen/x", ["/repo/gen/x"]],
    ["mkdir gen/dir", ["/repo/gen/dir"]],
    ["mkdir -p gen/a/b", ["/repo/gen/a/b"]],
    ["mkdir -m 755 gen/dir", ["/repo/gen/dir"]],
    ["mkfifo gen/pipe", ["/repo/gen/pipe"]],
    ["mkfifo -m 644 gen/pipe", ["/repo/gen/pipe"]],
    ["mknod gen/node p", ["/repo/gen/node"]],
    ["mknod -m 644 gen/node c 1 3", ["/repo/gen/node"]],
    ["truncate -s 0 gen/x", ["/repo/gen/x"]],
    ["truncate -s+10K gen/x", ["/repo/gen/x"]],
    ["truncate --size=1M gen/x gen/y", ["/repo/gen/x", "/repo/gen/y"]],
    ["truncate -r gen/ref gen/x", ["/repo/gen/x"]],
    ["shred gen/secret", ["/repo/gen/secret"]],
    ["shred -u -n 3 gen/secret", ["/repo/gen/secret"]],
    ["shred --iterations=2 gen/a gen/b", ["/repo/gen/a", "/repo/gen/b"]],
    ["chmod u+x gen/tool", ["/repo/gen/tool"]],
    ["chmod -R go-w gen/dir", ["/repo/gen/dir"]],
    ["chmod 755 gen/tool", ["/repo/gen/tool"]],
    ["chmod --reference=gen/ref gen/x", ["/repo/gen/x"]],
    ["chown user:group gen/x", ["/repo/gen/x"]],
    ["chown -R user gen/dir", ["/repo/gen/dir"]],
    ["chgrp group gen/x", ["/repo/gen/x"]],
    ["chattr +i gen/x", ["/repo/gen/x"]],
    ["chattr -a gen/x", ["/repo/gen/x"]],
    ["setfattr -n user.tag -v value gen/x", ["/repo/gen/x"]],
    ["setfattr -x user.tag gen/x", ["/repo/gen/x"]],
    ["getfattr gen/x", []],
    ["lsattr gen/x", []],
    ["dd if=gen/in of=gen/out bs=1M", ["/repo/gen/out"]],
    ["dd if=/dev/zero of=gen/img count=10", ["/repo/gen/img"]],
    ["dd if=gen/in of=-", []],
    ["dd if=gen/in of=/dev/null", []],
    ["dd --help", []],
    ["rsync -av gen/src/ gen/dst/", ["/repo/gen/dst"]],
    ["rsync -av gen/src gen/dst/", ["/repo/gen/dst/src"]],
    ["rsync gen/a gen/b gen/dst/", ["/repo/gen/dst/a", "/repo/gen/dst/b"]],
    ["rsync gen/a gen/b", ["/repo/gen/b"]],
    ["rsync --exclude=*.log gen/src/ gen/dst/", ["/repo/gen/dst"]],
    ["rsync -e ssh gen/a gen/b", ["/repo/gen/b"]],
    ["rsync --log-file=gen/rsync.log gen/a gen/b", ["/repo/gen/b", "/repo/gen/rsync.log"]],
    ["rsync --write-batch=gen/batch gen/a gen/b", ["/repo/gen/b", "/repo/gen/batch"]],
    ["rsync -n -av gen/src/ gen/dst/", []],
    ["rsync --dry-run gen/a gen/b", []],
    ["rsync gen/a host:gen/b", []],
    ["rsync gen/a user@host:gen/b", []],
    ["rsync host:gen/a gen/b", ["/repo/gen/b"]],
    ["rsync rsync://host/mod gen/b", ["/repo/gen/b"]],
    ["scp gen/a gen/b", ["/repo/gen/b"]],
    ["scp -P 2222 gen/a gen/b", ["/repo/gen/b"]],
    ["scp -r gen/a gen/b gen/dir/", ["/repo/gen/dir/a", "/repo/gen/dir/b"]],
    ["scp gen/a user@host:gen/b", []],
    ["scp user@host:gen/a gen/b", ["/repo/gen/b"]],
    ["rcp gen/a gen/b", ["/repo/gen/b"]],
    ["rcp gen/a host:gen/b", []],
    ["split -l 100 gen/big gen/part-", ["/repo/gen/part-aa"]],
    ["split gen/big", ["/repo/xaa"]],
    ["split -d -a 3 gen/big gen/part-", ["/repo/gen/part-000"]],
    ["split --numeric-suffixes=5 gen/big gen/part-", ["/repo/gen/part-05"]],
    ["split --hex-suffixes gen/big gen/part-", ["/repo/gen/part-00"]],
    ["split --additional-suffix=.txt gen/big gen/part-", ["/repo/gen/part-aa.txt"]],
    ["split -b 1M gen/big gen/part-", ["/repo/gen/part-aa"]],
    ["split --filter=gzip gen/big gen/part-", []],
    ["csplit -f gen/part- gen/big 10", ["/repo/gen/part-00"]],
    ["csplit gen/big 10", ["/repo/xx00"]],
    ["csplit -b %03d -f gen/part- gen/big 10", ["/repo/gen/part-000"]],
    ["rename foo bar gen/foo.txt", ["/repo/gen/bar.txt"]],
    ["rename -a foo bar gen/foo-foo.txt", ["/repo/gen/bar-bar.txt"]],
    ["rename -l foo bar gen/foo-foo.txt", ["/repo/gen/foo-bar.txt"]],
    ["rename -n foo bar gen/foo.txt", []],
    ["rename s/foo/bar/ gen/foo.txt", []],
    ["sponge gen/x", ["/repo/gen/x"]],
    ["sponge -a gen/x", ["/repo/gen/x"]],
    ["sponge", []],
    ["sort -o gen/sorted gen/in", ["/repo/gen/sorted"]],
    ["sort --output=gen/sorted gen/in", ["/repo/gen/sorted"]],
    ["sort -k2,2n -o gen/sorted gen/in", ["/repo/gen/sorted"]],
    ["sort gen/in", []],
    ["uniq gen/in gen/out", ["/repo/gen/out"]],
    ["uniq gen/in", []],
    ["uniq -c gen/in", []],
    ["uniq gen/in -", []],
    ["iconv -f utf-16 -t utf-8 -o gen/out gen/in", ["/repo/gen/out"]],
    ["iconv --output=gen/out gen/in", ["/repo/gen/out"]],
    ["iconv -l", []],
    ["iconv gen/in", []],
    ["uudecode -o gen/out gen/in.uue", ["/repo/gen/out"]],
    ["uudecode gen/in.uue", []],
    ["uuencode gen/in gen/name", []],
    ["xxd gen/in gen/out", ["/repo/gen/out"]],
    ["xxd -r gen/in gen/out", ["/repo/gen/out"]],
    ["xxd -o 16 gen/in gen/out", ["/repo/gen/out"]],
    ["xxd gen/in", []],
    ["patch -i gen/fix.patch -o gen/out gen/in", ["/repo/gen/out"]],
    ["patch --output=gen/out gen/in", ["/repo/gen/out"]],
    ["patch -r gen/rejects -o gen/out gen/in", ["/repo/gen/out", "/repo/gen/rejects"]],
    ["patch --dry-run -o gen/out gen/in", []],
    ["patch -p1 gen/in", []],
    ["awk -i inplace {print} gen/x", ["/repo/gen/x"]],
    ["awk {print} gen/x", []],
    ["awk -F: -i inplace {print} gen/x", ["/repo/gen/x"]],
    ["gawk -f gen/prog.awk -i inplace gen/x", ["/repo/gen/x"]],
    ["gawk --include=inplace {print} gen/x", ["/repo/gen/x"]],
    ["mawk {print} gen/x", []],
    ["dos2unix gen/x", ["/repo/gen/x"]],
    ["dos2unix -n gen/in gen/out", ["/repo/gen/out"]],
    ["dos2unix --newfile gen/in gen/out", ["/repo/gen/out"]],
    ["unix2dos gen/x", ["/repo/gen/x"]],
    ["mac2unix gen/x", ["/repo/gen/x"]],
    ["unix2mac gen/x", ["/repo/gen/x"]],
    ["dos2mac gen/x", ["/repo/gen/x"]],
    ["mac2dos gen/x", ["/repo/gen/x"]],
    ["dos2unix -c mac gen/x", ["/repo/gen/x"]],
    ["busybox cp gen/a gen/b", ["/repo/gen/b"]],
    ["toybox ln -s gen/a gen/b", ["/repo/gen/b"]],
    ["coreutils mv gen/a gen/b", ["/repo/gen/b"]],
    ["timeout 60 cp gen/a gen/b", ["/repo/gen/b"]],
    ["pnpm exec cp gen/a gen/b", ["/repo/gen/b"]],
    ["npx cp gen/a gen/b", ["/repo/gen/b"]],
    ["uv run cp gen/a gen/b", ["/repo/gen/b"]],
    ["stdbuf -oL cp gen/a gen/b", ["/repo/gen/b"]],
    ["sudo cp gen/a gen/b", ["/repo/gen/b"]],
    ["pnpm run cp gen/a gen/b", []],
    ["constructor gen/a gen/b", []],
    ["ls gen", []],
    ["cat gen/x", []],
    ["cp gen/a /dev/null", []],
    ["mv gen/a $HOME/gen/b", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
