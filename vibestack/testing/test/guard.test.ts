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

describe("shellWrites esbuild", () => {
  it("counts the files an esbuild build writes", () => {
    expect(shellWrites("esbuild src/app.ts --bundle --outfile=spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("esbuild src/app.ts src/worker.ts --bundle --outdir=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("esbuild src/app.ts --bundle --outfile=dist/app.js --metafile=test/traces/meta.json --mangle-cache=gen/cache.json", "/repo")).toEqual(["/repo/dist/app.js", "/repo/test/traces/meta.json", "/repo/gen/cache.json"]);
    expect(shellWrites("cd apps/app && esbuild src/app.ts --bundle --outfile=gen/app.js", "/repo")).toEqual(["/repo/apps/app/gen/app.js"]);
    expect(shellWrites("esbuild src/app.ts --outfile=gen/a=b.js", "/repo")).toEqual(["/repo/gen/a=b.js"]);
  });

  it("does not count esbuild output to stdout, reads, or values that merely name an output option", () => {
    expect(shellWrites("esbuild src/app.ts --bundle", "/repo")).toEqual([]);
    expect(shellWrites("esbuild src/app.ts --tsconfig=spec/lock.json --bundle", "/repo")).toEqual([]);
    expect(shellWrites("esbuild src/app.ts --define:OUT=--outfile=gen/app.js --bundle", "/repo")).toEqual([]);
    expect(shellWrites("esbuild src/app.ts --outfile gen/app.js", "/repo")).toEqual([]);
    expect(shellWrites("esbuild src/app.ts --outfile= --bundle", "/repo")).toEqual([]);
    expect(shellWrites("esbuild --help --outfile=gen/app.js", "/repo")).toEqual([]);
    expect(shellWrites("esbuild --version --outfile=gen/app.js", "/repo")).toEqual([]);
    expect(shellWrites("esbuild src/app.ts -- --outfile=gen/app.js", "/repo")).toEqual([]);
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
