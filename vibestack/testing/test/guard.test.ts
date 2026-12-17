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

describe("shellWrites flatc", () => {
  it("counts the output a flatc run writes", () => {
    expect(shellWrites("flatc --ts -o gen schema.fbs", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("flatc --python -o test/traces schema.fbs", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("flatc -b --schema -o gen schema.fbs", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("flatc --proto -o gen schema.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("flatc --ts schema.fbs", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("cd gen && flatc --ts ../schema.fbs", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx flatc --ts -o gen schema.fbs", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("flatc -I proto --ts -o gen schema.fbs", "/repo")).toEqual(["/repo/gen"]);
  });
  it("does not count a flatc run that writes nothing there", () => {
    expect(shellWrites("flatc schema.fbs", "/repo")).toEqual([]);
    expect(shellWrites("flatc --grpc -o gen schema.fbs", "/repo")).toEqual([]);
    expect(shellWrites("flatc --help --ts -o gen schema.fbs", "/repo")).toEqual([]);
    expect(shellWrites("flatc --ts -o /dev/null schema.fbs", "/repo")).toEqual([]);
    expect(shellWrites("echo --ts -o gen schema.fbs", "/repo")).toEqual([]);
  });
});
