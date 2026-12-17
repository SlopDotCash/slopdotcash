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
});

describe("shellWrites capnp", () => {
  it("counts the output directories a capnp compile run writes", () => {
    expect(shellWrites("capnp compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --output=rust:test/traces schema.capnp", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("capnp compile -o c++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --output c++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++ schema.capnp", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("cd gen && capnp compile -oc++ ../schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd test && capnp compile -oc++:traces schema.capnp", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("capnp compile -oc++:gen -orust:test/traces schema.capnp", "/repo")).toEqual(["/repo/gen", "/repo/test/traces"]);
    expect(shellWrites("capnp compile -o- -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile schema.capnp -oc++:gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --src-prefix=foo/bar -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --src-prefix foo/bar -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -Iimports -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -I imports -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --import-path=imports -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --import-path imports -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp -Iimports compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp --verbose compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp --no-standard-import compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --no-standard-import --verbose -v -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -voc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -vo c++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -o/opt/capnpc-foo:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -o./capnpc-foo:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen:sub schema.capnp", "/repo")).toEqual(["/repo/gen:sub"]);
    expect(shellWrites("capnp compile -oc++: schema.capnp", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("capnp compile -oc++:/repo/gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen/ schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx capnp compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec capnp compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx capnp compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("/usr/bin/capnp compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen -- -schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen -- --help", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --import-path --help -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen a.capnp b.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -ofoo-bar:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen", "/repo/gen"]);
    expect(shellWrites("capnp compile -Igen -oc++:test/traces schema.capnp", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("capnp compile schema.capnp --src-prefix=. -orust:gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count capnp runs that write no generated files", () => {
    expect(shellWrites("capnp compile schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -o- schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --output=- schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:gen", "/repo")).toEqual([]);
    expect(shellWrites("capnp --help", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:gen schema.capnp --help", "/repo")).toEqual([]);
    expect(shellWrites("capnp --version compile -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:gen schema.capnp --version", "/repo")).toEqual([]);
    expect(shellWrites("capnp help compile -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp help", "/repo")).toEqual([]);
    expect(shellWrites("capnp decode -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp encode -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp eval -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp id -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp frobnicate -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --bogus -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -x -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -vx -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp -oc++:gen compile schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp --src-prefix=. compile -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp --output=c++:gen compile schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile schema.capnp -o", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:gen schema.capnp --import-path", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:gen schema.capnp --src-prefix", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -o:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --output= schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:/dev/null schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:/dev/stdout schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --verbose=1 -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --no-standard-import=x -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("echo capnp compile -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp -- compile -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -- -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -h -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp --generate-id", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -o --help", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --src-prefix -oc++:gen schema.capnp", "/repo")).toEqual([]);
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

describe("shellWrites capnp", () => {
  it("counts the output directories a capnp compile run writes", () => {
    expect(shellWrites("capnp compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --output=rust:test/traces schema.capnp", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("capnp compile -o c++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --output c++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++ schema.capnp", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("cd gen && capnp compile -oc++ ../schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd test && capnp compile -oc++:traces schema.capnp", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("capnp compile -oc++:gen -orust:test/traces schema.capnp", "/repo")).toEqual(["/repo/gen", "/repo/test/traces"]);
    expect(shellWrites("capnp compile -o- -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile schema.capnp -oc++:gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --src-prefix=foo/bar -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --src-prefix foo/bar -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -Iimports -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -I imports -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --import-path=imports -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --import-path imports -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp -Iimports compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp --verbose compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp --no-standard-import compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --no-standard-import --verbose -v -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -voc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -vo c++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -o/opt/capnpc-foo:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -o./capnpc-foo:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen:sub schema.capnp", "/repo")).toEqual(["/repo/gen:sub"]);
    expect(shellWrites("capnp compile -oc++: schema.capnp", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("capnp compile -oc++:/repo/gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen/ schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx capnp compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec capnp compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx capnp compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("/usr/bin/capnp compile -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen -- -schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen -- --help", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile --import-path --help -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen a.capnp b.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -ofoo-bar:gen schema.capnp", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("capnp compile -oc++:gen -oc++:gen schema.capnp", "/repo")).toEqual(["/repo/gen", "/repo/gen"]);
    expect(shellWrites("capnp compile -Igen -oc++:test/traces schema.capnp", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("capnp compile schema.capnp --src-prefix=. -orust:gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count capnp runs that write no generated files", () => {
    expect(shellWrites("capnp compile schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -o- schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --output=- schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:gen", "/repo")).toEqual([]);
    expect(shellWrites("capnp --help", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:gen schema.capnp --help", "/repo")).toEqual([]);
    expect(shellWrites("capnp --version compile -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:gen schema.capnp --version", "/repo")).toEqual([]);
    expect(shellWrites("capnp help compile -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp help", "/repo")).toEqual([]);
    expect(shellWrites("capnp decode -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp encode -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp eval -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp id -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp frobnicate -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --bogus -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -x -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -vx -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp -oc++:gen compile schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp --src-prefix=. compile -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp --output=c++:gen compile schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile schema.capnp -o", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:gen schema.capnp --import-path", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:gen schema.capnp --src-prefix", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -o:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --output= schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:/dev/null schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -oc++:/dev/stdout schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --verbose=1 -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --no-standard-import=x -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("echo capnp compile -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp -- compile -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -- -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -h -oc++:gen schema.capnp", "/repo")).toEqual([]);
    expect(shellWrites("capnp --generate-id", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile -o --help", "/repo")).toEqual([]);
    expect(shellWrites("capnp compile --src-prefix -oc++:gen schema.capnp", "/repo")).toEqual([]);
  });
});
