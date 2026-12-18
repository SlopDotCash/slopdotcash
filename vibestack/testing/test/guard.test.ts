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

describe("shellWrites gofmt", () => {
  it("counts the files a gofmt run writes", () => {
    expect(shellWrites("gofmt -w gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("gofmt -w gen/a.go gen/b.go", "/repo")).toEqual(["/repo/gen/a.go", "/repo/gen/b.go"]);
    expect(shellWrites("gofmt -s -w gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("gofmt -e -l -d -w gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("gofmt --w gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("gofmt -w=true gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("gofmt -r 'a[b:len(a)] -> a[b:]' -w gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("gofmt -r='a -> b' -w gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("gofmt -w -- gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("gofmt -w gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("gofmt -cpuprofile gen/cpu.out gen/a.go", "/repo")).toEqual(["/repo/gen/cpu.out"]);
    expect(shellWrites("gofmt -cpuprofile=gen/cpu.out -w gen/a.go", "/repo")).toEqual(["/repo/gen/cpu.out", "/repo/gen/a.go"]);
    expect(shellWrites("npx gofmt -w gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("pnpm exec gofmt -w gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("/usr/local/go/bin/gofmt -w gen/a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
    expect(shellWrites("cd gen && gofmt -w a.go", "/repo")).toEqual(["/repo/gen/a.go"]);
  });

  it("does not count gofmt runs that write no named file", () => {
    expect(shellWrites("gofmt gen/a.go", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -l gen/a.go", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -d gen/a.go", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -s gen/a.go", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -w", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -w=false gen/a.go", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -w=maybe gen/a.go", "/repo")).toEqual([]);
    expect(shellWrites("gofmt gen/a.go -w", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -w gen/a.go -s", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -x -w gen/a.go", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -h", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -r", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -cpuprofile", "/repo")).toEqual([]);
    expect(shellWrites("gofmt ---w gen/a.go", "/repo")).toEqual([]);
    expect(shellWrites("echo gofmt -w gen/a.go", "/repo")).toEqual([]);
  });
});
