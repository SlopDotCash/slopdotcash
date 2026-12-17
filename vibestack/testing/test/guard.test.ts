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

describe("shellWrites lighthouse", () => {
  const url = "https://example.com";
  it("counts the report file --output-path names, in space and = forms", () => {
    expect(shellWrites(`lighthouse ${url} --output-path gen/report.html`, "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites(`lighthouse ${url} --output-path=gen/report.html`, "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites(`lighthouse ${url} --output-path test/traces/report.html`, "/repo")).toEqual(["/repo/test/traces/report.html"]);
    expect(shellWrites(`lighthouse ${url} --output json --output-path=gen/report.json`, "/repo")).toEqual(["/repo/gen/report.json"]);
    expect(shellWrites(`lighthouse ${url} --url-file=urls.txt --output-path=gen/reports`, "/repo")).toEqual(["/repo/gen/reports"]);
    expect(shellWrites(`cd gen && lighthouse ${url} --output-path report.html`, "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites(`pnpm exec lighthouse ${url} --output-path gen/report.html`, "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites(`./node_modules/.bin/lighthouse ${url} --output-path gen/report.html`, "/repo")).toEqual(["/repo/gen/report.html"]);
  });

  it("counts the directory a default HTML or CSV report is saved in", () => {
    expect(shellWrites(`lighthouse ${url}`, "/repo")).toEqual(["/repo"]);
    expect(shellWrites(`cd gen && lighthouse ${url}`, "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites(`cd test/traces && lighthouse ${url}`, "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites(`lighthouse ${url} --output csv`, "/repo")).toEqual(["/repo"]);
    expect(shellWrites(`lighthouse ${url} --output json --output html`, "/repo")).toEqual(["/repo"]);
  });

  it("does not count JSON or stdout output, or options that print and exit", () => {
    expect(shellWrites(`lighthouse ${url} --output json`, "/repo")).toEqual([]);
    expect(shellWrites(`lighthouse ${url} --output-path stdout`, "/repo")).toEqual([]);
    expect(shellWrites(`lighthouse ${url} --output-path=`, "/repo")).toEqual([]);
    expect(shellWrites("lighthouse --help", "/repo")).toEqual([]);
    expect(shellWrites("lighthouse --version", "/repo")).toEqual([]);
    expect(shellWrites(`lighthouse ${url} --list-all-audits`, "/repo")).toEqual([]);
    expect(shellWrites(`lighthouse ${url} --list-trace-categories --output-path gen/x.html`, "/repo")).toEqual([]);
  });

  it("counts the lantern data file and the gather-mode artifacts folder", () => {
    expect(shellWrites(`lighthouse ${url} --output json --lantern-data-output-path gen/lantern.json`, "/repo")).toEqual(["/repo/gen/lantern.json"]);
    expect(shellWrites(`lighthouse ${url} -G`, "/repo")).toEqual(["/repo/latest-run"]);
    expect(shellWrites(`cd gen && lighthouse ${url} -G`, "/repo")).toEqual(["/repo/gen/latest-run"]);
    expect(shellWrites(`lighthouse ${url} -GA=gen/artifacts`, "/repo")).toEqual(["/repo/gen/artifacts", "/repo"]);
    expect(shellWrites(`lighthouse ${url} --gather-mode=gen/artifacts`, "/repo")).toEqual(["/repo/gen/artifacts"]);
    expect(shellWrites(`lighthouse ${url} -A=gen/artifacts --output json`, "/repo")).toEqual([]);
  });

  it("reads value options as inputs, not output paths", () => {
    expect(shellWrites(`lighthouse ${url} --config-path gen/config.js --output json`, "/repo")).toEqual([]);
    expect(shellWrites(`lighthouse ${url} --only-categories performance seo --output json`, "/repo")).toEqual([]);
    expect(shellWrites(`lighthouse ${url} --only-audits gen --output-path gen/report.html`, "/repo")).toEqual(["/repo/gen/report.html"]);
    expect(shellWrites(`lighthouse ${url} --extra-headers gen/headers.json --output json`, "/repo")).toEqual([]);
    expect(shellWrites(`lighthouse ${url} --precomputed-lantern-data-path gen/in.json --output json`, "/repo")).toEqual([]);
    expect(shellWrites(`lighthouse ${url} --output-path gen/a.html --output-path report.html`, "/repo")).toEqual(["/repo/report.html"]);
    expect(shellWrites(`lighthouse-ci ${url} --output-path gen/report.html`, "/repo")).toEqual([]);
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
