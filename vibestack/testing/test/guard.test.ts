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

describe("shellWrites object-storage transfers", () => {
  it("counts where an rclone, aws s3, gsutil, gcloud storage, azcopy, mc, s3cmd or b2 transfer puts its files", () => {
    const cases: [string, string[]][] = [
    ["rclone copy remote:src gen/copy", ["/repo/gen/copy"]],
    ["rclone copy remote:foo.txt gen/", ["/repo/gen/foo.txt"]],
    ["rclone sync remote:src gen/copy", ["/repo/gen/copy"]],
    ["rclone move remote:src gen/copy", ["/repo/gen/copy"]],
    ["rclone copyto remote:foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["rclone moveto remote:foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["rclone copyurl https://example.com/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["rclone copy src gen/copy", ["/repo/gen/copy"]],
    ["rclone copy --exclude gen --transfers 4 remote:src gen/copy", ["/repo/gen/copy"]],
    ["rclone copy --exclude=gen remote:src gen/copy", ["/repo/gen/copy"]],
    ["rclone --config cfg/rclone.conf copy remote:src gen/copy", ["/repo/gen/copy"]],
    ["rclone copy remote:src gen/copy --log-file gen/rclone.log", ["/repo/gen/copy","/repo/gen/rclone.log"]],
    ["rclone sync remote:src gen/copy --backup-dir gen/backups", ["/repo/gen/copy","/repo/gen/backups"]],
    ["rclone copy :s3:bucket/src gen/copy", ["/repo/gen/copy"]],
    ["rclone copy remote:src other:copy", []],
    ["rclone copy src remote:copy", []],
    ["rclone copy src remote:copy --log-file gen/rclone.log", ["/repo/gen/rclone.log"]],
    ["rclone copy src remote:copy --backup-dir gen/backup", ["/repo/gen/backup"]],
    ["gsutil cp src.txt gs://bucket/foo.txt -L gen/gsutil.log", ["/repo/gen/gsutil.log"]],
    ["gcloud storage cp src.txt gs://bucket/foo.txt --manifest-path gen/manifest.csv", ["/repo/gen/manifest.csv"]],
    ["rclone copy --dry-run remote:src gen/copy", []],
    ["rclone copy -n remote:src gen/copy", []],
    ["rclone sync -nv remote:src gen/copy", []],
    ["rclone ls remote:src", []],
    ["rclone lsd remote:src", []],
    ["rclone cat remote:foo.txt", []],
    ["rclone check remote:src gen/copy", []],
    ["rclone size remote:src", []],
    ["rclone copy remote:src", []],
    ["rclone copy -- remote:-foo gen/copy", ["/repo/gen/copy"]],
    ["aws s3 cp s3://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["aws s3 cp s3://bucket/foo.txt gen/", ["/repo/gen/foo.txt"]],
    ["aws s3 cp --recursive s3://bucket/src gen/copy", ["/repo/gen/copy"]],
    ["aws s3 sync s3://bucket/src gen/copy", ["/repo/gen/copy"]],
    ["aws s3 mv s3://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["aws --profile work --region eu-west-1 s3 cp s3://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["aws s3 cp --exclude gen --storage-class STANDARD s3://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["aws s3 cp s3://bucket/foo.txt gen/foo.txt --profile work", ["/repo/gen/foo.txt"]],
    ["aws s3api get-object --bucket bucket --key foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["aws s3 cp src/foo.txt s3://bucket/foo.txt", []],
    ["aws s3 sync src s3://bucket/copy", []],
    ["aws s3 cp s3://bucket/foo.txt s3://other/foo.txt", []],
    ["aws s3 cp --dryrun s3://bucket/foo.txt gen/foo.txt", []],
    ["aws s3 sync --dryrun s3://bucket/src gen/copy", []],
    ["aws s3 ls s3://bucket/src", []],
    ["aws s3 presign s3://bucket/foo.txt", []],
    ["aws s3api head-object --bucket bucket --key foo.txt", []],
    ["aws s3api put-object --bucket bucket --key foo.txt --body src/foo.txt", []],
    ["aws s3 cp s3://bucket/foo.txt", []],
    ["gsutil cp gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["gsutil cp gs://bucket/foo.txt gen/", ["/repo/gen/foo.txt"]],
    ["gsutil cp gs://bucket/a.txt gs://bucket/b.txt gen", ["/repo/gen/a.txt","/repo/gen/b.txt"]],
    ["gsutil -m cp -r gs://bucket/src gen/copy", ["/repo/gen/copy"]],
    ["gsutil rsync -r gs://bucket/src gen/copy", ["/repo/gen/copy"]],
    ["gsutil mv gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["gsutil -o GSUtil:parallel_process_count=4 cp gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["gsutil cp -a public-read -s STANDARD gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["gsutil cp -L gen/gsutil.log gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt","/repo/gen/gsutil.log"]],
    ["gsutil cp src/foo.txt gs://bucket/foo.txt", []],
    ["gsutil rsync -r src gs://bucket/copy", []],
    ["gsutil cp -n gs://bucket/foo.txt gen/foo.txt", []],
    ["gsutil rsync -n -r gs://bucket/src gen/copy", []],
    ["gsutil ls gs://bucket/src", []],
    ["gsutil cat gs://bucket/foo.txt", []],
    ["gsutil stat gs://bucket/foo.txt", []],
    ["gcloud storage cp gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["gcloud storage cp gs://bucket/foo.txt gen/", ["/repo/gen/foo.txt"]],
    ["gcloud storage rsync gs://bucket/src gen/copy", ["/repo/gen/copy"]],
    ["gcloud storage mv gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["gcloud --project my-project storage cp gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["gcloud storage cp --project=my-project gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["gcloud storage cp -n gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["gcloud storage cp src/foo.txt gs://bucket/foo.txt", []],
    ["gcloud storage rsync --dry-run gs://bucket/src gen/copy", []],
    ["gcloud storage ls gs://bucket/src", []],
    ["gcloud storage cat gs://bucket/foo.txt", []],
    ["azcopy copy https://acct.blob.core.windows.net/c/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["azcopy copy https://acct.blob.core.windows.net/c/src gen/copy --recursive", ["/repo/gen/copy"]],
    ["azcopy sync https://acct.blob.core.windows.net/c/src gen/copy", ["/repo/gen/copy"]],
    ["azcopy copy --exclude-pattern gen https://acct.blob.core.windows.net/c/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["azcopy copy src/foo.txt https://acct.blob.core.windows.net/c/foo.txt", []],
    ["azcopy copy --dry-run https://acct.blob.core.windows.net/c/foo.txt gen/foo.txt", []],
    ["azcopy list https://acct.blob.core.windows.net/c/src", []],
    ["azcopy jobs list", []],
    ["mc cp alias/bucket/foo.txt ./gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["mc cp alias/bucket/foo.txt /repo/gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["mc mirror alias/bucket/src ./gen/copy", ["/repo/gen/copy"]],
    ["mc mv alias/bucket/foo.txt ../gen/foo.txt", ["/gen/foo.txt"]],
    ["mc cp --exclude gen alias/bucket/foo.txt ./gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["mc cp src/foo.txt alias/bucket/foo.txt", []],
    ["mc mirror ./src alias/bucket/copy", []],
    ["mc cp alias/bucket/foo.txt other/bucket/foo.txt", []],
    ["mc mirror --dry-run alias/bucket/src ./gen/copy", []],
    ["mc ls alias/bucket/src", []],
    ["mc cat alias/bucket/foo.txt", []],
    ["s3cmd get s3://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["s3cmd get s3://bucket/foo.txt", ["/repo/foo.txt"]],
    ["s3cmd get --recursive s3://bucket/src gen/copy", ["/repo/gen/copy"]],
    ["s3cmd sync s3://bucket/src gen/copy", ["/repo/gen/copy"]],
    ["s3cmd -c cfg/s3cfg get s3://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["s3cmd get --exclude gen s3://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["s3cmd put src/foo.txt s3://bucket/foo.txt", []],
    ["s3cmd sync src s3://bucket/copy", []],
    ["s3cmd get --dry-run s3://bucket/foo.txt gen/foo.txt", []],
    ["s3cmd ls s3://bucket/src", []],
    ["s3cmd info s3://bucket/foo.txt", []],
    ["b2 file download b2://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["b2 sync b2://bucket/src gen/copy", ["/repo/gen/copy"]],
    ["b2 download-file-by-name bucket foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["b2 download-file-by-id file-id gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["b2 file upload bucket src/foo.txt foo.txt", []],
    ["b2 sync src b2://bucket/copy", []],
    ["b2 sync --dry-run b2://bucket/src gen/copy", []],
    ["b2 ls bucket src", []],
    ["b2 file info b2://bucket/foo.txt", []],
    ["sudo rclone copy remote:src gen/copy", ["/repo/gen/copy"]],
    ["pnpm exec rclone copy remote:src gen/copy", ["/repo/gen/copy"]],
    ["npx rclone copy remote:src gen/copy", ["/repo/gen/copy"]],
    ["uv run aws s3 cp s3://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["busybox rclone copy remote:src gen/copy", ["/repo/gen/copy"]],
    ["env FOO=bar gsutil cp gs://bucket/foo.txt gen/foo.txt", ["/repo/gen/foo.txt"]],
    ["/usr/bin/rclone copy remote:src gen/copy", ["/repo/gen/copy"]],
    ["cd sub && rclone copy remote:src gen/copy", ["/repo/sub/gen/copy"]],
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["cat gen/foo.txt", []],
    ["ls gen", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
