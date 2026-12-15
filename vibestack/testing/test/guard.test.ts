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

describe("iconv and openssl output options in the guard", () => {
  it("counts iconv and openssl output files as writes, not their inputs", () => {
    expect(shellWrites("iconv -f UTF-8 -t ASCII -o gen/f in.txt", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("iconv --from-code=UTF-8 --output=gen/f in.txt", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("iconv -co gen/f in.txt", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("iconv -ogen/f in.txt", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("openssl enc -in in.txt -out gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("openssl genpkey -algorithm RSA -out gen/key.pem", "/repo")).toEqual(["/repo/gen/key.pem"]);
    expect(shellWrites("openssl req -new -keyout gen/key.pem -out gen/req.csr", "/repo")).toEqual(["/repo/gen/key.pem", "/repo/gen/req.csr"]);
    expect(shellWrites("openssl x509 -in cert.pem -out=gen/cert.pem", "/repo")).toEqual(["/repo/gen/cert.pem"]);
  });
  it("does not count standard output or non-output options as writes", () => {
    expect(shellWrites("iconv -f UTF-8 -t ASCII -o - in.txt", "/repo")).toEqual([]);
    expect(shellWrites("iconv -f UTF-8 -t ASCII in.txt", "/repo")).toEqual([]);
    expect(shellWrites("openssl enc -outform PEM -in in.txt -out -", "/repo")).toEqual([]);
    expect(shellWrites("openssl dgst -sha256 in.txt", "/repo")).toEqual([]);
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
