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

describe("touch and output options in the guard", () => {
  it("counts touch operands as writes", () => {
    expect(shellWrites("touch spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("touch -c gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("touch -r spec/lock.json gen/f", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("touch --reference=spec/lock.json -d tomorrow gen/f", "/repo")).toEqual([
      "/repo/gen/f",
    ]);
    expect(shellWrites("touch -- -weird", "/repo")).toEqual(["/repo/-weird"]);
    expect(decide({ tool: "Bash", command: "touch test/traces/x.json", cwd: "/repo" }).kind).toBe(
      "ask",
    );
  });

  it("counts sort, curl and wget output files as writes", () => {
    expect(shellWrites("sort -o spec/lock.json spec/lock.json", "/repo")).toEqual([
      "/repo/spec/lock.json",
    ]);
    expect(shellWrites("sort --output=gen/f -k 2 input", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("sort -ogen/f input", "/repo")).toEqual(["/repo/gen/f"]);
    expect(shellWrites("sort spec/lock.json", "/repo")).toEqual([]);
    expect(shellWrites("curl -o spec/lock.json https://example.com/x", "/repo")).toEqual([
      "/repo/spec/lock.json",
    ]);
    expect(shellWrites("curl -sLo gen/f https://example.com/x", "/repo")).toEqual(["/repo/gen/f"]);
    expect(
      shellWrites("curl --output=gen/f -H 'x: y' https://example.com/x", "/repo"),
    ).toEqual(["/repo/gen/f"]);
    expect(shellWrites("curl -d @spec/lock.json https://example.com/x", "/repo")).toEqual([]);
    expect(shellWrites("curl -o - https://example.com/x", "/repo")).toEqual([]);
    expect(shellWrites("wget -O spec/lock.json https://example.com/x", "/repo")).toEqual([
      "/repo/spec/lock.json",
    ]);
    expect(shellWrites("wget -qOgen/f https://example.com/x", "/repo")).toEqual(["/repo/gen/f"]);
    expect(
      shellWrites(
        "wget --output-document=gen/f --output-file=gen/log https://example.com/x",
        "/repo",
      ),
    ).toEqual(["/repo/gen/f", "/repo/gen/log"]);
    expect(shellWrites("wget -O - https://example.com/x", "/repo")).toEqual([]);
    expect(shellWrites("wget https://example.com/x", "/repo")).toEqual([]);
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
