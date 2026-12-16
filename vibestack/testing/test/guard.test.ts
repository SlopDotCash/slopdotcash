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

describe("shellWrites docusaurus", () => {
  it("counts the directory a Docusaurus run writes", () => {
    expect(shellWrites("docusaurus build --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus build --out-dir=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("docusaurus build gen --out-dir .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("docusaurus build --config gen/docusaurus.config.js --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus build --locale fr --out-dir test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("docusaurus build -l fr --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus build -lfr --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus build --dev --no-minify --bundle-analyzer --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus build --out-dir build --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus build --out-dir /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("cd sub && docusaurus build --out-dir gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("cd sub && docusaurus build --out-dir ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus deploy --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus deploy --target-dir gen --out-dir test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("docusaurus deploy --locale fr --config gen/docusaurus.config.js --out-dir .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("docusaurus deploy --skip-build=false --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus serve --build --dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus serve --dir test/traces --build --port 3000 --host gen", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("docusaurus serve -h gen -p 3000 --build --dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec docusaurus build --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx docusaurus deploy --out-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("docusaurus build --out-dir gen --locale fr", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count runs that write nowhere named", () => {
    expect(shellWrites("docusaurus", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus build", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus build gen", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus build --config gen/docusaurus.config.js --locale gen", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus build --out-dir", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus build --out-dir=", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus deploy", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus deploy --skip-build --out-dir gen", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus deploy --target-dir gen", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus serve --dir gen", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus serve --build", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus start --host gen --port 3000 --config gen/docusaurus.config.js", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus clear gen", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus write-translations gen --locale fr", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus build --help --out-dir gen", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus --help build --out-dir gen", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus --version", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus -V", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus -h", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus build -- --out-dir gen", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus swizzle @docusaurus/theme-classic Footer --eject", "/repo")).toEqual([]);
    expect(shellWrites("docusaurus write-heading-ids gen docs/a.md", "/repo")).toEqual([]);
  });
});
