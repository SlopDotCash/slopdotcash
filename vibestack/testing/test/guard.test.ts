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

describe("shellWrites rustfmt", () => {
  it("counts the files a rustfmt run writes", () => {
    expect(shellWrites("rustfmt gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("rustfmt gen/a.rs gen/b.rs", "/repo")).toEqual(["/repo/gen/a.rs", "/repo/gen/b.rs"]);
    expect(shellWrites("rustfmt --emit files gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("rustfmt --emit=files gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("rustfmt -l gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("rustfmt --files-with-diff gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("rustfmt --backup gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs", "/repo/gen/a.bk"]);
    expect(shellWrites("rustfmt --backup gen/a", "/repo")).toEqual(["/repo/gen/a", "/repo/gen/a.bk"]);
    expect(shellWrites("rustfmt --edition 2021 gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("rustfmt --edition=2021 --color never gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("rustfmt --config max_width=80 gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("rustfmt gen/a.rs --edition 2021", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("rustfmt -- gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("rustfmt --print-config default gen/rustfmt.toml", "/repo")).toEqual(["/repo/gen/rustfmt.toml"]);
    expect(shellWrites("rustfmt --print-config=default gen/rustfmt.toml", "/repo")).toEqual(["/repo/gen/rustfmt.toml"]);
    expect(shellWrites("rustfmt --print-config minimal gen/min.toml gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs", "/repo/gen/min.toml"]);
    expect(shellWrites("npx rustfmt gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("pnpm exec rustfmt gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("/root/.cargo/bin/rustfmt gen/a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
    expect(shellWrites("cd gen && rustfmt a.rs", "/repo")).toEqual(["/repo/gen/a.rs"]);
  });
  it("does not count rustfmt runs that write no named file", () => {
    expect(shellWrites("rustfmt --check gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --check -l gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --emit stdout gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --emit=stdout gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --emit json gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --check", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --print-config default", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --print-config current gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --print-config bogus gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --print-config minimal gen/min.toml", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --check --emit files gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --emit bogus gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --help gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt -h", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --version gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --bogus gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --edition", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --edition 1999 gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt -v -q gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("echo rustfmt gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt - gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --config emit_mode=stdout gen/a.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --skip-children gen/a.rs", "/repo")).toEqual([]);
  });
});
