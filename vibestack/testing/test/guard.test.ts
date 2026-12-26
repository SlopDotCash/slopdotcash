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

describe("shellWrites bioimage", () => {
  it("counts the file this family writes, and only that file", () => {
    expect(shellWrites("cellprofiler -c -p pipeline.cppipe -o gen/output", "/repo")).toEqual(["/repo/gen/output"]);
    expect(shellWrites("cellprofiler --run-headless --pipeline pipeline.cppipe --output-directory gen/output", "/repo")).toEqual(["/repo/gen/output"]);
    expect(shellWrites("ilastik --headless --project project.ilp --output_filename_format gen/results.h5 image.tif", "/repo")).toEqual(["/repo/gen/results.h5"]);
    expect(shellWrites("ilastik --headless --project project.ilp --output_filename_format=gen/{nickname}_results.h5 image.tif", "/repo")).toEqual(["/repo/gen/{nickname}_results.h5"]);
    expect(shellWrites("cd gen && cellprofiler -c -p ../pipeline.cppipe -o output", "/repo")).toEqual(["/repo/gen/output"]);
    expect(shellWrites("sudo cellprofiler -c -p pipeline.cppipe -o gen/output", "/repo")).toEqual(["/repo/gen/output"]);
    expect(shellWrites("cellprofiler --help", "/repo")).toEqual([]);
    expect(shellWrites("ilastik --headless --project project.ilp image.tif", "/repo")).toEqual([]);
    expect(shellWrites("cellprofiler -c -p pipeline.cppipe -o -", "/repo")).toEqual([]);
    expect(shellWrites("cellprofiler -c -p pipeline.cppipe -o /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("ilastik --output_filename_format https://example.com/results.h5 image.tif", "/repo")).toEqual([]);
    expect(shellWrites("cellprofiler -c -p pipeline.cppipe -o $OUT", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
