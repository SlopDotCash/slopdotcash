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

describe("shellWrites thrift", () => {
  it("counts the output directory a thrift run writes", () => {
    expect(shellWrites("thrift --gen java -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --gen js:node,ts -out test/traces schema.thrift", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("thrift -gen py -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift -r --gen cpp -o gen/ schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --recurse --gen go:package_prefix=example.com/gen -out gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --gen java --gen rb -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    for (const gen of ["c_glib", "cl", "d", "dart"]) expect(shellWrites(`thrift --gen ${gen} -o gen schema.thrift`, "/repo")).toEqual(["/repo/gen"]);
    for (const gen of ["delphi", "erl", "gv", "haxe"]) expect(shellWrites(`thrift --gen ${gen} -o gen schema.thrift`, "/repo")).toEqual(["/repo/gen"]);
    for (const gen of ["html", "javame", "json", "kotlin"]) expect(shellWrites(`thrift --gen ${gen} -o gen schema.thrift`, "/repo")).toEqual(["/repo/gen"]);
    for (const gen of ["lua", "markdown", "mmd", "netstd"]) expect(shellWrites(`thrift --gen ${gen} -o gen schema.thrift`, "/repo")).toEqual(["/repo/gen"]);
    for (const gen of ["ocaml", "perl", "php", "rb"]) expect(shellWrites(`thrift --gen ${gen} -o gen schema.thrift`, "/repo")).toEqual(["/repo/gen"]);
    for (const gen of ["rs", "st", "xml", "xsd"]) expect(shellWrites(`thrift --gen ${gen} -o gen schema.thrift`, "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --gen java schema.thrift", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("cd gen && thrift --gen java ../schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd apps/app && thrift --gen java -o ../../gen ../../schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx thrift --gen java -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec thrift --gen py -out gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx thrift --gen go -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("/usr/bin/thrift --gen java -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift -I proto -I includes --gen java -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --I proto --gen java --o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --gen java -o other -out gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --gen java -out other -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --gen java -o /repo/gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift -strict -nowarn -v --allow-neg-keys --allow-64bit-consts --gen java -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --verbose --debug --gen java -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift -Iold old -Inew new --gen java -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --gen java:beans,fullcamel -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --gen nosuchlang --gen java -o gen schema.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --gen java -o gen -weird.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("thrift --gen java -out . schema.thrift", "/repo")).toEqual(["/repo"]);
  });

  it("does not count thrift forms that write nothing or are not understood", () => {
    for (const command of [
      "thrift schema.thrift",
      "thrift -o gen schema.thrift",
      "thrift --gen nosuchlang -o gen schema.thrift",
      "thrift --gen java -o gen",
      "thrift --gen java",
      "thrift --help",
      "thrift -help",
      "thrift --version",
      "thrift -version",
      "thrift --gen java -o gen --help",
      "thrift --gen java -o gen --version",
      "thrift --audit old.thrift --gen java -o gen schema.thrift",
      "thrift --audit old.thrift schema.thrift",
      "thrift schema.thrift --gen java",
      "thrift --gen java schema.thrift other.thrift",
      "thrift --gen=java -o gen schema.thrift",
      "thrift --genjava -o gen schema.thrift",
      "thrift -ogen --gen java schema.thrift",
      "thrift -Igen --gen java schema.thrift",
      "thrift -- --gen java -o gen schema.thrift",
      "thrift --unknown --gen java -o gen schema.thrift",
      "thrift -I --gen -o gen schema.thrift",
      "thrift --gen -o gen schema.thrift",
      "thrift --gen '' -o gen schema.thrift",
      "thrift --gen java -o /dev/null schema.thrift",
      "thrift --gen java -out /dev/stdout schema.thrift",
      "thrift --gen java -o '' schema.thrift",
      "echo --gen java -o gen schema.thrift",
      "flatc --ts -o gen schema.fbs",
    ]) expect(shellWrites(command, "/repo")).toEqual([]);
  });
});
