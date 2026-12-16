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

describe("shellWrites vite build", () => {
  it("counts the output directory and manifests a vite build writes", () => {
    expect(shellWrites("vite build --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vite build apps/app --outDir gen", "/repo")).toEqual(["/repo/apps/app/gen"]);
    expect(shellWrites("cd apps/app && vite build --outDir gen", "/repo")).toEqual(["/repo/apps/app/gen"]);
    expect(shellWrites("pnpm exec vite build --outDir test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("npx vite build --outDir=gen --assetsDir static --manifest --ssrManifest=meta.json", "/repo")).toEqual(["/repo/gen", "/repo/gen/static", "/repo/gen/.vite/manifest.json", "/repo/gen/meta.json"]);
    expect(shellWrites("vite build --manifest=../spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("vite build --outDir dist --outDir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("vite build --ssr src/entry.ts --outDir gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count a bare build, other vite commands, reads, or values that merely name an output option", () => {
    expect(shellWrites("vite build", "/repo")).toEqual([]);
    expect(shellWrites("vite --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("vite preview --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("vite build --config spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("vite build -c spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("vite build --base=--outDir=gen", "/repo")).toEqual([]);
    expect(shellWrites("vite build --outDir gen --help", "/repo")).toEqual([]);
    expect(shellWrites("vite build -- --outDir gen", "/repo")).toEqual([]);
    expect(shellWrites("vite build --manifest --no-manifest", "/repo")).toEqual([]);
    expect(shellWrites("vite build --outDir", "/repo")).toEqual([]);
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
