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


describe("shellWrites parcel", () => {
  it("counts the directories a Parcel run writes", () => {
    expect(shellWrites("parcel build src/index.html --dist-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx parcel build src/index.html --dist-dir test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("pnpm exec parcel build src/index.html --cache-dir .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("yarn parcel watch src/index.html --dist-dir gen --cache-dir gen/cache", "/repo")).toEqual(["/repo/gen", "/repo/gen/cache"]);
    expect(shellWrites("parcel src/index.html --dist-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("parcel serve src/index.html --dist-dir=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("parcel build src/index.html --dist-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("parcel build src/index.html --dist-dir out --dist-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("parcel build src/index.html --cache-dir gen --no-cache", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("parcel build src/index.html --dist-dir gen --cache-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd spec && parcel build ../src/index.html --dist-dir .", "/repo")).toEqual(["/repo/spec"]);
    expect(shellWrites("parcel build src/index.html --config gen/.parcelrc --dist-dir out", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("parcel serve src/index.html -p 3000 --dist-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("parcel serve src/index.html -p3000 --cache-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("parcel build src/index.html --target modern --dist-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("parcel build src/index.html --public-url /gen/ --dist-dir out", "/repo")).toEqual(["/repo/out"]);
    expect(shellWrites("parcel3 build src/index.html --dist-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx parcel build src/index.html --dist-dir gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("parcel build src/index.html --dist-dir /repo/gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("parcel build src/index.html --detailed-report --dist-dir gen", "/repo")).toEqual(["/repo/gen"]);
  });
  it("does not count Parcel runs that name no output or cache directory, or exit before writing", () => {
    expect(shellWrites("parcel build src/index.html", "/repo")).toEqual([]);
    expect(shellWrites("parcel src/index.html", "/repo")).toEqual([]);
    expect(shellWrites("parcel --help", "/repo")).toEqual([]);
    expect(shellWrites("parcel build src/index.html --dist-dir gen -V", "/repo")).toEqual([]);
    expect(shellWrites("parcel --version --dist-dir gen", "/repo")).toEqual([]);
    expect(shellWrites("parcel build src/index.html --dist-dir", "/repo")).toEqual([]);
    expect(shellWrites("parcel build src/index.html --cache-dir", "/repo")).toEqual([]);
    expect(shellWrites("parcel build src/index.html --config gen/.parcelrc", "/repo")).toEqual([]);
    expect(shellWrites("parcel serve src/index.html --cert gen/cert.pem --key gen/key.pem", "/repo")).toEqual([]);
    expect(shellWrites("parcel build src/index.html --public-url gen/", "/repo")).toEqual([]);
    expect(shellWrites("parcel build src/index.html -- --dist-dir gen", "/repo")).toEqual([]);
    expect(shellWrites("parcel build src/index.html --no-cache", "/repo")).toEqual([]);
    expect(shellWrites("parcel build src/index.html --reporter gen/reporter.js", "/repo")).toEqual([]);
    expect(shellWrites("parcel serve src/index.html --open gen", "/repo")).toEqual([]);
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
