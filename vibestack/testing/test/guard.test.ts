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

describe("shellWrites workflow-manager", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("snakemake --report gen/report.html", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("snakemake --archive gen/archive.tar.gz", "/repo")).toEqual(["/repo/gen/archive.tar.gz"]);
    expect(shellWrites("nextflow run main.nf -with-report gen/report.html", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("nextflow run main.nf -with-trace gen/trace.txt -with-timeline gen/timeline.html", "/repo")).toEqual(["/repo/gen/trace.txt", "/repo/gen/timeline.html"]);
    expect(shellWrites("nextflow run main.nf -with-dag gen/dag.html", "/repo")).toEqual(["/repo/gen/dag.html"]);
    expect(shellWrites("cwltool --outdir gen workflow.cwl input.yml", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cwltool --outdir=gen workflow.cwl input.yml", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("dbt run --target-path gen/target", "/repo")).toEqual(["/repo/gen/target"]);
    expect(shellWrites("dbt docs generate --target-path gen/target --log-path gen/logs", "/repo")).toEqual(["/repo/gen/target", "/repo/gen/logs"]);
    expect(shellWrites("miniwdl run -d gen/run workflow.wdl", "/repo")).toEqual(["/repo/gen/run"]);
    expect(shellWrites("miniwdl run --dir gen/run workflow.wdl", "/repo")).toEqual(["/repo/gen/run"]);
    expect(shellWrites("planemo test --test_output gen/results.json workflow.ga", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("cd gen && cwltool --outdir out ../workflow.cwl ../input.yml", "/repo")).toEqual(["/repo/gen/out"]);
    expect(shellWrites("sudo nextflow run main.nf -with-report gen/report.html", "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites("snakemake --help", "/repo")).toEqual([]);
    expect(shellWrites("nextflow run main.nf", "/repo")).toEqual([]);
    expect(shellWrites("cwltool --outdir - workflow.cwl", "/repo")).toEqual([]);
    expect(shellWrites("snakemake --report /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("nextflow run main.nf -with-report https://example.com/report.html", "/repo")).toEqual([]);
    expect(shellWrites("dbt run --target-path $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
