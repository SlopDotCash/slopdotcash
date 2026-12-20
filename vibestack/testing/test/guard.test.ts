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

describe("shellWrites placement", () => {
  it("counts where a copy, move, install, link, scp, rsync, dd, truncate, touch, mkdir or mkfifo puts its files", () => {
    const cases: [string, string[]][] = [
    ["cp src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["cp -r src gen/copy", ["/repo/gen/copy"]],
    ["cp src/a.txt src/b.txt gen/", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["cp src/a.txt src/b.txt gen", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["cp -t gen src/a.txt src/b.txt", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["cp --target-directory=gen src/a.txt", ["/repo/gen/a.txt"]],
    ["cp --target-directory gen src/a.txt", ["/repo/gen/a.txt"]],
    ["cp -rtgen src/a.txt", ["/repo/gen/a.txt"]],
    ["cp -a --parents src/deep/foo.txt gen/", ["/repo/gen/src/deep/foo.txt"]],
    ["cp -b src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt","/repo/gen/foo.txt~"]],
    ["cp -S .bak src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt","/repo/gen/foo.txt.bak"]],
    ["cp --backup=simple --suffix=.old src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt","/repo/gen/foo.txt.old"]],
    ["cp --backup=none src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["cp --preserve=mode,timestamps src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["cp -- src/-foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["gcp src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["mv src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["mv src/a.txt src/b.txt gen/", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["mv -t gen src/a.txt", ["/repo/gen/a.txt"]],
    ["mv -f -S .bak src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt","/repo/gen/foo.txt.bak"]],
    ["mv --backup=numbered src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt","/repo/gen/foo.txt.~1~"]],
    ["gmv src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["install -m 755 src/tool gen/tool", ["/repo/gen/tool"]],
    ["install -m755 -o root -g wheel src/tool gen/tool", ["/repo/gen/tool"]],
    ["install --mode=644 --owner=root src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["install -D src/deep/foo.txt gen/deep/foo.txt", ["/repo/gen/deep/foo.txt"]],
    ["install -t gen src/a.txt src/b.txt", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["install -d gen/a gen/b", ["/repo/gen/a","/repo/gen/b"]],
    ["install --directory -m 755 gen/a", ["/repo/gen/a"]],
    ["install -b -S .bak src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt","/repo/gen/foo.txt.bak"]],
    ["ln -s ../src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["ln src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["ln -sf /elsewhere/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["ln -s src/a.txt src/b.txt gen/", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["ln -s -t gen src/a.txt src/b.txt", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["ln -s --target-directory=gen src/a.txt", ["/repo/gen/a.txt"]],
    ["ln -s some/dir/target", ["/repo/target"]],
    ["ln -s some/dir/target/", ["/repo/target"]],
    ["ln -s -r src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["ln -b src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt","/repo/gen/foo.txt~"]],
    ["scp host:src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["scp -P 2222 -i ~/.ssh/id host:a.txt host:b.txt gen/", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["scp -r host:src gen/copy", ["/repo/gen/copy"]],
    ["scp -o StrictHostKeyChecking=no host:foo.txt gen/", ["/repo/gen/foo.txt"]],
    ["scp src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["rsync -a src/ gen/copy/", ["/repo/gen/copy"]],
    ["rsync -a src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["rsync -a src/a.txt src/b.txt gen/", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["rsync -av --exclude gen --exclude='*.md' src/ gen/copy/", ["/repo/gen/copy"]],
    ["rsync -a -e 'ssh -p 2222' host:src/ gen/copy/", ["/repo/gen/copy"]],
    ["rsync -a --delete src/ gen/copy/", ["/repo/gen/copy"]],
    ["rsync -a --log-file=gen/rsync.log src/ gen/copy/", ["/repo/gen/copy","/repo/gen/rsync.log"]],
    ["rsync -a --write-batch=gen/batch src/ gen/copy/", ["/repo/gen/copy","/repo/gen/batch"]],
    ["rsync -ab --backup-dir=gen/backups src/ gen/copy/", ["/repo/gen/copy","/repo/gen/backups"]],
    ["rsync -ab --suffix=.old src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt","/repo/gen/foo.txt.old"]],
    ["rsync -a --chmod=Du=rwx src/ gen/copy/", ["/repo/gen/copy"]],
    ["rsync -a --files-from=list.txt . gen/copy/", ["/repo/gen/copy"]],
    ["dd if=src.img of=gen/disk.img bs=1M", ["/repo/gen/disk.img"]],
    ["dd of=gen/disk.img", ["/repo/gen/disk.img"]],
    ["truncate -s 0 gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["truncate --size=1M gen/a.bin gen/b.bin", ["/repo/gen/a.bin","/repo/gen/b.bin"]],
    ["truncate -r src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["touch gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["touch -d '2026-01-01' gen/a.txt gen/b.txt", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["touch -t 202601010000 gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["touch -r src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["mkdir gen/new", ["/repo/gen/new"]],
    ["mkdir -p gen/a/b", ["/repo/gen/a/b"]],
    ["mkdir -m 755 gen/a gen/b", ["/repo/gen/a","/repo/gen/b"]],
    ["mkfifo gen/pipe", ["/repo/gen/pipe"]],
    ["mkfifo -m 600 gen/pipe", ["/repo/gen/pipe"]],
    ["sudo cp src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["pnpm exec cp src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["npx mv src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["busybox cp src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["busybox ln -s src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["uv run rsync -a src/ gen/copy/", ["/repo/gen/copy"]],
    ["bundle exec install -m 755 src/tool gen/tool", ["/repo/gen/tool"]],
    ["env FOO=1 cp src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["/bin/cp src/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["cd gen && cp ../src/foo.txt foo.txt", ["/repo/gen/foo.txt"]],
    ["echo x > gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["echo x | tee gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["echo x >> gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["cp src/foo.txt", []],
    ["cp --help", []],
    ["cp -t gen", []],
    ["mv src/foo.txt", []],
    ["ln -s", []],
    ["install -m 755", []],
    ["scp src/foo.txt host:gen/foo.txt", []],
    ["scp -P 2222 src/foo.txt user@host:/srv/foo.txt", []],
    ["rsync src/", []],
    ["rsync --list-only src/", []],
    ["rsync -an src/ gen/copy/", []],
    ["rsync -a --dry-run src/ gen/copy/", []],
    ["rsync -a src/ host:gen/copy/", []],
    ["rsync -a src/ rsync://host/module/", []],
    ["dd if=gen/disk.img bs=1M", []],
    ["dd if=src.img of=/dev/null", []],
    ["dd if=src.img of=-", []],
    ["truncate -s 0", []],
    ["touch", []],
    ["mkdir", []],
    ["cat gen/foo.txt", []],
    ["ls -la gen", []],
    ["cp src/foo.txt /dev/null", []],
    ["echo cp src/foo.txt gen/foo.txt", []],
    ["diff src/foo.txt gen/foo.txt", []],
    ["stat gen/foo.txt", []],
    ["readlink gen/foo.txt", []],
    ["rsync --version", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
