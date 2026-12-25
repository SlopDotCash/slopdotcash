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

describe("shellWrites backup tools", () => {
  it("counts the file a backup or snapshot tool writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/redirect.txt", ["/repo/gen/redirect.txt"]],
    ["echo x | tee gen/tee.txt", ["/repo/gen/tee.txt"]],
    ["restic -r gen/repo init", ["/repo/gen/repo"]],
    ["restic init --repo=gen/repo", ["/repo/gen/repo"]],
    ["restic -rgen/repo backup gen/src", ["/repo/gen/repo"]],
    ["restic backup --repo gen/repo --exclude gen/tmp gen/src", ["/repo/gen/repo"]],
    ["restic -r s3:bucket/repo backup gen/src", []],
    ["restic -r sftp:user@host/repo backup gen/src", []],
    ["restic backup gen/src", []],
    ["restic -r gen/repo backup --dry-run gen/src", []],
    ["restic -r gen/repo backup -n gen/src", []],
    ["restic -r gen/repo forget --keep-daily 7 --prune", ["/repo/gen/repo"]],
    ["restic -r gen/repo prune", ["/repo/gen/repo"]],
    ["restic -r gen/repo unlock", ["/repo/gen/repo"]],
    ["restic -r gen/repo migrate", ["/repo/gen/repo"]],
    ["restic -r gen/repo repair index", ["/repo/gen/repo"]],
    ["restic -r gen/repo rebuild-index", ["/repo/gen/repo"]],
    ["restic -r gen/repo copy --from-repo s3:bucket/old latest", ["/repo/gen/repo"]],
    ["restic -r gen/repo key add", ["/repo/gen/repo"]],
    ["restic -r gen/repo key list", []],
    ["restic -r gen/repo restore latest --target gen/restore", ["/repo/gen/restore"]],
    ["restic restore --target=gen/restore --include gen/file latest", ["/repo/gen/restore"]],
    ["restic -r gen/repo restore latest", []],
    ["restic -r gen/repo mount gen/mnt", ["/repo/gen/mnt"]],
    ["restic generate --bash-completion gen/restic.bash", ["/repo/gen/restic.bash"]],
    ["restic generate --man gen/man", ["/repo/gen/man"]],
    ["restic -r gen/repo snapshots", []],
    ["restic -r gen/repo ls latest gen/src", []],
    ["restic -r gen/repo dump latest gen/file.txt", []],
    ["restic -r gen/repo check --read-data", []],
    ["restic -r gen/repo stats latest", []],
    ["restic backup --repo $DEST gen/src", []],
    ["borg init --encryption repokey gen/repo", ["/repo/gen/repo"]],
    ["borg create gen/repo::daily gen/src", ["/repo/gen/repo"]],
    ["borg create --compression zstd gen/repo::daily gen/src", ["/repo/gen/repo"]],
    ["borg create user@host:repo::daily gen/src", []],
    ["borg create ssh://user@host/repo::daily gen/src", []],
    ["borg create --dry-run gen/repo::daily gen/src", []],
    ["borg create -n gen/repo::daily gen/src", []],
    ["borg delete gen/repo::old", ["/repo/gen/repo"]],
    ["borg prune --keep-daily 7 gen/repo", ["/repo/gen/repo"]],
    ["borg compact gen/repo", ["/repo/gen/repo"]],
    ["borg check gen/repo", []],
    ["borg check --repair gen/repo", ["/repo/gen/repo"]],
    ["borg extract gen/repo::daily", ["/repo"]],
    ["borg extract --destination gen/restore gen/repo::daily", ["/repo/gen/restore"]],
    ["borg export-tar gen/repo::daily gen/daily.tar", ["/repo/gen/daily.tar"]],
    ["borg export-tar gen/repo::daily -", []],
    ["borg export-key gen/repo gen/repo.key", ["/repo/gen/repo.key"]],
    ["borg key export gen/repo gen/repo.key", ["/repo/gen/repo.key"]],
    ["borg key change-passphrase gen/repo", ["/repo/gen/repo"]],
    ["borg key list", []],
    ["borg mount gen/repo::daily gen/mnt", ["/repo/gen/mnt"]],
    ["borg umount gen/mnt", []],
    ["borg config gen/repo additional_free_space 1G", ["/repo/gen/repo"]],
    ["borg config gen/repo additional_free_space", []],
    ["borg info gen/repo::daily", []],
    ["borg list gen/repo", []],
    ["borg import-tar gen/repo::daily gen/daily.tar", ["/repo/gen/repo"]],
    ["attic init gen/repo", ["/repo/gen/repo"]],
    ["attic create gen/repo::daily gen/src", ["/repo/gen/repo"]],
    ["attic extract gen/repo::daily", ["/repo"]],
    ["borgmatic create", []],
    ["borgmatic create --repository gen/repo", ["/repo/gen/repo"]],
    ["borgmatic extract --archive latest --destination gen/restore", ["/repo/gen/restore"]],
    ["borgmatic config generate --destination gen/borgmatic.yaml", ["/repo/gen/borgmatic.yaml"]],
    ["borgmatic mount --archive latest --mount-point gen/mnt", ["/repo/gen/mnt"]],
    ["borgmatic key export --destination gen/repo.key", ["/repo/gen/repo.key"]],
    ["borgmatic check", []],
    ["duplicity gen/src file://gen/backup", ["/repo/gen/backup"]],
    ["duplicity full --encrypt-key ABC123 gen/src file://gen/backup", ["/repo/gen/backup"]],
    ["duplicity incremental gen/src gen/backup", ["/repo/gen/backup"]],
    ["duplicity gen/src s3://bucket/backup", []],
    ["duplicity gen/src ssh://user@host/backup", []],
    ["duplicity --dry-run gen/src file://gen/backup", []],
    ["duplicity restore file://gen/backup gen/restore", ["/repo/gen/restore"]],
    ["duplicity restore --file-to-restore gen/file.txt s3://bucket/backup gen/restore", ["/repo/gen/restore"]],
    ["duplicity verify file://gen/backup gen/src", []],
    ["duplicity collection-status file://gen/backup", []],
    ["duplicity list-current-files file://gen/backup", []],
    ["duplicity cleanup file://gen/backup", ["/repo/gen/backup"]],
    ["duplicity remove-older-than 30D file://gen/backup", ["/repo/gen/backup"]],
    ["duplicity remove-all-but-n-full 2 file://gen/backup", ["/repo/gen/backup"]],
    ["duplicity full-if-older-than 1M gen/src file://gen/backup", ["/repo/gen/backup"]],
    ["kopia repository create filesystem --path=gen/repo", ["/repo/gen/repo"]],
    ["kopia repository create filesystem --path gen/repo --config-file gen/kopia.config", ["/repo/gen/repo", "/repo/gen/kopia.config"]],
    ["kopia repository create s3 --bucket mybucket", []],
    ["kopia repository connect filesystem --path gen/repo --config-file gen/kopia.config", ["/repo/gen/kopia.config"]],
    ["kopia snapshot create gen/src", []],
    ["kopia snapshot restore k1234 gen/restore", ["/repo/gen/restore"]],
    ["kopia mount k1234 gen/mnt", ["/repo/gen/mnt"]],
    ["kopia snapshot list", []],
    ["kopia server start --tls-generate-cert --tls-cert-file gen/cert.pem --tls-key-file gen/key.pem", ["/repo/gen/cert.pem", "/repo/gen/key.pem"]],
    ["kopia server start --tls-cert-file gen/cert.pem --tls-key-file gen/key.pem", []],
    ["rustic -r gen/repo init", ["/repo/gen/repo"]],
    ["rustic backup --repository gen/repo gen/src", ["/repo/gen/repo"]],
    ["rustic -r s3:bucket/repo backup gen/src", []],
    ["rustic -r gen/repo forget --keep-daily 7", ["/repo/gen/repo"]],
    ["rustic -r gen/repo prune", ["/repo/gen/repo"]],
    ["rustic -r gen/repo restore latest gen/restore", ["/repo/gen/restore"]],
    ["rustic -r gen/repo mount latest gen/mnt", ["/repo/gen/mnt"]],
    ["rustic -r gen/repo snapshots", []],
    ["rustic -r gen/repo dump latest gen/file.txt", []],
    ["rustic -r gen/repo check", []],
    ["duplicacy init myid gen/storage", ["/repo/gen/storage", "/repo/.duplicacy"]],
    ["duplicacy init -e myid s3://bucket/storage", ["/repo/.duplicacy"]],
    ["duplicacy init myid gen/storage -pref-dir gen/prefs", ["/repo/gen/storage", "/repo/gen/prefs"]],
    ["duplicacy backup", []],
    ["duplicacy backup -storage default -threads 4", []],
    ["duplicacy restore -r 3", ["/repo"]],
    ["duplicacy restore -r 3 gen/file.txt", ["/repo/gen/file.txt"]],
    ["duplicacy copy -from default -to offsite", []],
    ["duplicacy check -storage default", []],
    ["duplicacy set -storage default -key password -value secret", ["/repo/.duplicacy"]],
    ["duplicacy add -copy default -e offsite-id gen/offsite", ["/repo/gen/offsite", "/repo/.duplicacy"]],
    ["rdiff-backup backup gen/src gen/backup", ["/repo/gen/backup"]],
    ["rdiff-backup gen/src gen/backup", ["/repo/gen/backup"]],
    ["rdiff-backup backup gen/src user@host::backup", []],
    ["rdiff-backup restore --at now gen/backup gen/restore", ["/repo/gen/restore"]],
    ["rdiff-backup restore user@host::backup gen/restore", ["/repo/gen/restore"]],
    ["rdiff-backup -r now gen/backup gen/restore", ["/repo/gen/restore"]],
    ["rdiff-backup compare gen/src gen/backup", []],
    ["rdiff-backup list increments gen/backup", []],
    ["rdiff-backup --list-increments gen/backup", []],
    ["rdiff-backup verify gen/backup", []],
    ["rdiff-backup remove increments --older-than 2W gen/backup", ["/repo/gen/backup"]],
    ["rdiff-backup --remove-older-than 2W gen/backup", ["/repo/gen/backup"]],
    ["dar -c gen/backup -R gen/src", ["/repo/gen/backup.1.dar"]],
    ["dar --create gen/backup --fs-root gen/src", ["/repo/gen/backup.1.dar"]],
    ["dar -c - -R gen/src", []],
    ["dar -x gen/backup -R gen/restore", ["/repo/gen/restore"]],
    ["dar --extract gen/backup --fs-root gen/restore", ["/repo/gen/restore"]],
    ["dar -x gen/backup", ["/repo"]],
    ["dar -t gen/backup", []],
    ["dar -l gen/backup", []],
    ["dar -d gen/backup -R gen/src", []],
    ["dar -C gen/catalog -A gen/backup", ["/repo/gen/catalog.1.dar"]],
    ["dar -+ gen/merged -A gen/backup", ["/repo/gen/merged.1.dar"]],
    ["dar -y gen/repaired -A gen/backup", ["/repo/gen/repaired.1.dar"]],
    ["dar -e -c gen/backup -R gen/src", []],
    ["obnam -r gen/repo init", ["/repo/gen/repo"]],
    ["obnam backup --repository gen/repo gen/src", ["/repo/gen/repo"]],
    ["obnam -r gen/repo forget --keep 7d", ["/repo/gen/repo"]],
    ["obnam -r gen/repo restore gen/restore", ["/repo/gen/restore"]],
    ["obnam -r gen/repo restore --to gen/restore latest", ["/repo/gen/restore"]],
    ["obnam -r gen/repo list", []],
    ["obnam -r gen/repo verify", []],
    ["zbackup init gen/repo", ["/repo/gen/repo"]],
    ["zbackup backup gen/repo/daily", ["/repo/gen/repo/daily"]],
    ["zbackup restore gen/repo/daily", []],
    ["zbackup gc gen/repo", ["/repo/gen/repo"]],
    ["bup init -d gen/bupdir", ["/repo/gen/bupdir"]],
    ["bup init", []],
    ["bup -d gen/bupdir save -n daily gen/src", ["/repo/gen/bupdir"]],
    ["bup save -n daily gen/src", []],
    ["bup restore -C gen/restore daily", ["/repo/gen/restore"]],
    ["bup restore daily", ["/repo"]],
    ["bup join daily", []],
    ["bup ls daily", []],
    ["tarsnap --create -f daily gen/src", []],
    ["tarsnap --extract -f daily -C gen/restore", ["/repo/gen/restore"]],
    ["tarsnap -x -f daily", ["/repo"]],
    ["tarsnap --list -f daily", []],
    ["tarsnap --keygen --keyfile gen/tarsnap.key --user me@example.com --machine host", ["/repo/gen/tarsnap.key"]],
    ["tarsnap --delete -f old", []],
    ["unison gen/src gen/dest -batch", ["/repo/gen/src", "/repo/gen/dest"]],
    ["unison gen/src ssh://user@host/dest -batch", ["/repo/gen/src"]],
    ["unison gen/src gen/dest -prefer gen/src -logfile gen/unison.log", ["/repo/gen/src", "/repo/gen/dest", "/repo/gen/unison.log"]],
    ["unison myprofile -logfile gen/unison.log", ["/repo/gen/unison.log"]],
    ["unison myprofile", []],
    ["unison gen/src gen/dest -testserver", []],
    ["velero backup download daily", ["/repo"]],
    ["velero restore download daily-restore", ["/repo"]],
    ["velero backup create daily --include-namespaces app", []],
    ["velero backup describe daily --details", []],
    ["velero backup logs daily", []],
    ["snapper --root-prefix gen/root create --description daily", ["/repo/gen/root/.snapshots"]],
    ["snapper create --description daily", []],
    ["snapper create-config gen/subvolume", ["/repo/gen/subvolume/.snapshots"]],
    ["snapper --root-prefix gen/root delete 3", ["/repo/gen/root/.snapshots"]],
    ["snapper --root-prefix gen/root undochange 1..2", ["/repo/gen/root"]],
    ["snapper list", []],
    ["snapper -c root status 1..2", []],
    ["btrfs subvolume snapshot gen/src gen/snap", ["/repo/gen/snap"]],
    ["btrfs subvolume snapshot -r gen/src gen/snap", ["/repo/gen/snap"]],
    ["btrfs subvolume create gen/subvolume", ["/repo/gen/subvolume"]],
    ["btrfs subvolume list gen/mnt", []],
    ["btrfs subvolume delete gen/subvolume", []],
    ["btrfs receive gen/dest", ["/repo/gen/dest"]],
    ["btrfs send gen/snap", []],
    ["btrfs filesystem defrag gen/file.img", ["/repo/gen/file.img"]],
    ["btrfs filesystem mkfile gen/swapfile 1G", ["/repo/gen/swapfile"]],
    ["btrfs property set gen/subvolume ro false", []],
    ["pnpm exec restic -r gen/repo backup gen/src", ["/repo/gen/repo"]],
    ["uvx --from borgbackup borg create gen/repo::daily gen/src", ["/repo/gen/repo"]],
    ["sudo borg create gen/repo::daily gen/src", ["/repo/gen/repo"]],
    ["pnpm run backup", []],
    ["restic --help", []],
    ["borg create --help", []],
    ["restic version", []],
    ["cd gen && restic -r repo backup src", ["/repo/gen/repo"]],
    ["restic -r gen/repo backup gen/src && borg create gen/repo2::daily gen/src", ["/repo/gen/repo", "/repo/gen/repo2"]],
    ["echo restic -r gen/repo backup gen/src", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
