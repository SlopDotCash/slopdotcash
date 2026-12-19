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

describe("shellWrites msgfmt", () => {
  it("counts the output file a msgfmt run writes", () => {
    const writes = [
      "msgfmt -o gen/messages.mo src/messages.po",
      "msgfmt --output-file=gen/messages.mo src/messages.po",
      "msgfmt -ogen/messages.mo src/messages.po",
      "msgfmt -o gen/messages.mo src/a.po src/b.po",
      "msgfmt --check --use-fuzzy -o gen/messages.mo src/messages.po",
      "msgfmt -cv -o gen/messages.mo src/messages.po",
      "msgfmt -D locale -o gen/messages.mo messages.po",
      "msgfmt --directory=locale --output-file=gen/messages.mo messages.po",
      "msgfmt --endianness=big --alignment=8 -o gen/messages.mo src/messages.po",
      "msgfmt -a 8 --no-hash --no-convert --no-redundancy -o gen/messages.mo src/messages.po",
      "msgfmt --statistics --verbose --strict -o gen/messages.mo src/messages.po",
      "msgfmt --check-accelerators -P -o gen/messages.mo src/messages.properties",
      "msgfmt src/messages.po -o gen/messages.mo",
      "msgfmt -o gen/first.mo -o gen/messages.mo src/messages.po",
      "msgfmt -o gen/messages.mo -",
      "npx msgfmt -o gen/messages.mo src/messages.po",
      "pnpm exec msgfmt -o gen/messages.mo src/messages.po",
      "/usr/bin/msgfmt -o gen/messages.mo src/messages.po",
      "cd gen && msgfmt -o messages.mo ../src/messages.po",
    ];
    for (const line of writes) expect(shellWrites(line, "/repo")).toEqual(["/repo/gen/messages.mo"]);
  });

  it("does not count msgfmt runs without a claimed output file", () => {
    const controls = [
      "msgfmt src/messages.po",
      "msgfmt --strict src/messages.po",
      "msgfmt -o - src/messages.po",
      "msgfmt --output-file=- src/messages.po",
      "msgfmt -o gen/messages.mo",
      "msgfmt --help -o gen/messages.mo src/messages.po",
      "msgfmt -h -o gen/messages.mo src/messages.po",
      "msgfmt --version -o gen/messages.mo src/messages.po",
      "msgfmt -V -o gen/messages.mo src/messages.po",
      "msgfmt --java -o gen/messages.mo src/messages.po",
      "msgfmt -j -o gen/messages.mo src/messages.po",
      "msgfmt --java2 -o gen/messages.mo src/messages.po",
      "msgfmt --csharp -o gen/messages.mo src/messages.po",
      "msgfmt --csharp-resources -o gen/messages.mo src/messages.po",
      "msgfmt --tcl -o gen/messages.mo src/messages.po",
      "msgfmt --qt -o gen/messages.mo src/messages.po",
      "msgfmt --desktop -o gen/messages.mo src/messages.po",
      "msgfmt --xml -o gen/messages.mo src/messages.po",
      "msgfmt -r resource -o gen/messages.mo src/messages.po",
      "msgfmt -l en -o gen/messages.mo src/messages.po",
      "msgfmt -d locale -o gen/messages.mo src/messages.po",
      "msgfmt --template=app.desktop.in -o gen/messages.mo src/messages.po",
      "msgfmt --language=en -o gen/messages.mo src/messages.po",
      "msgfmt --replace-text -o gen/messages.mo src/messages.po",
      "msgfmt --source -o gen/messages.mo src/messages.po",
      "msgfmt --bogus -o gen/messages.mo src/messages.po",
      "msgfmt -z -o gen/messages.mo src/messages.po",
      "msgfmt -o",
      "msgfmt --output-file= src/messages.po",
      "msgfmt --output-file gen/messages.mo src/messages.po",
      "msgfmt --directory locale -o gen/messages.mo messages.po",
      "msgfmt --alignment=abc -o gen/messages.mo src/messages.po",
      "msgfmt -a x -o gen/messages.mo src/messages.po",
      "msgfmt --endianness=middle -o gen/messages.mo src/messages.po",
      "msgfmt --check-accelerators=ab -o gen/messages.mo src/messages.po",
      "msgfmt --check-accelerators=a -o gen/messages.mo src/messages.po",
      "msgfmt -o gen/messages.mo src/*.po",
      "msgfmt -o gen/*.mo src/messages.po",
      "msgfmt -- -o gen/messages.mo src/messages.po",
      "echo msgfmt -o gen/messages.mo src/messages.po",
    ];
    for (const line of controls) expect(shellWrites(line, "/repo")).toEqual([]);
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
