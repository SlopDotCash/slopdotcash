import fs from "node:fs";
import os from "node:os";
import path from "node:path";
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

describe("in-place compressors in the guard", () => {
  it("counts the file each compressor writes and the input it removes", () => {
    expect(shellWrites("gzip spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json.gz"]);
    expect(shellWrites("gunzip spec/lock.json.gz", "/repo")).toEqual(["/repo/spec/lock.json.gz", "/repo/spec/lock.json"]);
    expect(shellWrites("gzip -d spec/lock.json.gz", "/repo")).toEqual(["/repo/spec/lock.json.gz", "/repo/spec/lock.json"]);
    expect(shellWrites("gunzip spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("bzip2 spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json.bz2"]);
    expect(shellWrites("bunzip2 spec/lock.json.bz2", "/repo")).toEqual(["/repo/spec/lock.json.bz2", "/repo/spec/lock.json"]);
    expect(shellWrites("xz spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json.xz"]);
    expect(shellWrites("unxz spec/lock.json.xz", "/repo")).toEqual(["/repo/spec/lock.json.xz", "/repo/spec/lock.json"]);
    expect(shellWrites("gzip -S .zz spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json.zz"]);
    expect(shellWrites("gzip -d -S .qqq spec/lock.json.qqq", "/repo")).toEqual(["/repo/spec/lock.json.qqq", "/repo/spec/lock.json"]);
    expect(shellWrites("gzip -- notes.txt", "/repo")).toEqual(["/repo/notes.txt", "/repo/notes.txt.gz"]);
  });

  it("counts zstd output, which keeps its input unless --rm or -o names the file", () => {
    expect(shellWrites("zstd spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json.zst"]);
    expect(shellWrites("unzstd spec/lock.json.zst", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("zstd --rm spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json.zst"]);
    expect(shellWrites("zstd -o spec/lock.json in.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("zstd --output=spec/lock.json in.txt", "/repo")).toEqual(["/repo/spec/lock.json"]);
  });

  it("does not count standard output, testing, listing or a kept input as a write", () => {
    expect(shellWrites("gzip -c spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("gzip -t spec/lock.json.gz", "/repo")).toEqual([]);
    expect(shellWrites("gzip -l spec/lock.json.gz", "/repo")).toEqual([]);
    expect(shellWrites("xz --stdout spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("gzip -k notes.txt", "/repo")).toEqual(["/repo/notes.txt.gz"]);
    expect(shellWrites("gzip -", "/repo")).toEqual([]);
    expect(shellWrites("unxz notes.txt", "/repo")).toEqual([]);
  });

  it("counts a digit level flag like any other compressor flag", () => {
    expect(shellWrites("gzip -9 spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json.gz"]);
    expect(shellWrites("gzip -9f spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json.gz"]);
  });

  it("counts abbreviated long options like the full spelling", () => {
    expect(shellWrites("gzip --kee spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json.gz"]);
    expect(shellWrites("gzip --decomp spec/lock.json.gz", "/repo")).toEqual(["/repo/spec/lock.json.gz", "/repo/spec/lock.json"]);
    expect(shellWrites("gzip --suf=.zz spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json.zz"]);
    expect(shellWrites("gzip --suf .zz spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/spec/lock.json.zz"]);
    expect(shellWrites("gzip --stdou spec/lock.json", "/repo")).toEqual([]);
  });

  it("counts the files under a recursive operand, not the directory", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "guard-"));
    try {
      fs.writeFileSync(path.join(root, "pnpm-workspace.yaml"), "");
      fs.mkdirSync(path.join(root, "spec"));
      fs.writeFileSync(path.join(root, "spec", "lock.json"), "{}");
      fs.mkdirSync(path.join(root, "docs"));
      fs.writeFileSync(path.join(root, "docs", "notes.txt"), "hi");
      expect(shellWrites("gzip -r spec", root)).toEqual([path.join(root, "spec", "lock.json"), path.join(root, "spec", "lock.json.gz")]);
      expect(decide({ tool: "Bash", command: "gzip -r spec", cwd: root }).kind).toBe("deny");
      expect(shellWrites("gzip --rec docs", root)).toEqual([path.join(root, "docs", "notes.txt"), path.join(root, "docs", "notes.txt.gz")]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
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
