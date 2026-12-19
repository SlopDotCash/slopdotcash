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

describe("in-place rewriters", () => {
  const root = `${import.meta.dirname}/../../..`;
  const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;

  it("counts every rewriter's file operands as writes, past its value options and expression", () => {
    const writes: [string, string[]][] = [
      ["prettier --parser json --write spec/lock.json", [`${root}/spec/lock.json`]],
      ["eslint --config cfg.js --fix spec/lock.json", [`${root}/spec/lock.json`]],
      ["biome check --write spec/lock.json", [`${root}/spec/lock.json`]],
      ["ruff check --fix spec/lock.json", [`${root}/spec/lock.json`]],
      ["ruff format spec/lock.json", [`${root}/spec/lock.json`]],
      ["gofmt -w spec/lock.json", [`${root}/spec/lock.json`]],
      ["clang-format -i spec/lock.json", [`${root}/spec/lock.json`]],
      ["black --line-length 88 spec/lock.json", [`${root}/spec/lock.json`]],
      ["isort spec/lock.json", [`${root}/spec/lock.json`]],
      ["rustfmt --edition 2021 spec/lock.json", [`${root}/spec/lock.json`]],
      ["deno fmt spec/lock.json", [`${root}/spec/lock.json`]],
      ["terraform fmt spec/lock.json", [`${root}/spec/lock.json`]],
      ["sponge spec/lock.json", [`${root}/spec/lock.json`]],
      ["sd a b spec/lock.json", [`${root}/spec/lock.json`]],
      ["yq -i '.a=1' spec/lock.json other.yaml", [`${root}/spec/lock.json`, `${root}/other.yaml`]],
      ["gawk -i inplace '{print}' spec/lock.json", [`${root}/spec/lock.json`]],
      ["sed -i 's/a/b/' spec/lock.json", [`${root}/spec/lock.json`]],
      ["sed -e 's/a/b/' -i spec/lock.json", [`${root}/spec/lock.json`]],
      ["perl -i -pe 's/a/b/' spec/lock.json", [`${root}/spec/lock.json`]],
      ["ruby -i -pe 'gsub(/a/,\"b\")' spec/lock.json", [`${root}/spec/lock.json`]],
      ["vim +wq spec/lock.json", [`${root}/spec/lock.json`]],
      ["nvim --headless -c 'wq' spec/lock.json", [`${root}/spec/lock.json`]],
    ];
    for (const [command, expected] of writes) expect(shellWrites(command, root)).toEqual(expected);
    expect(kind("prettier --write spec/lock.json")).toBe("deny");
    expect(kind("black test/traces/run1.json")).toBe("ask");
    expect(kind("cd test && prettier --write traces/run1.json")).toBe("ask");
  });

  it("counts nothing for a rewriter that only prints, checks or dry-runs", () => {
    for (const command of [
      "prettier spec/lock.json", "prettier --check spec/lock.json", "prettier --write=false spec/lock.json",
      "eslint spec/lock.json", "eslint --fix-dry-run spec/lock.json", "biome check spec/lock.json",
      "ruff check spec/lock.json", "ruff format --check spec/lock.json", "gofmt spec/lock.json",
      "clang-format spec/lock.json", "black --check spec/lock.json", "black --diff spec/lock.json",
      "isort --check-only spec/lock.json", "rustfmt --check spec/lock.json", "deno fmt --check spec/lock.json",
      "terraform fmt -check spec/lock.json", "terraform fmt -write=false spec/lock.json",
      "sd -p a b spec/lock.json", "yq '.a' spec/lock.json", "awk '{print}' spec/lock.json",
      "gawk -i json '{print}' spec/lock.json", "sed 's/a/b/' spec/lock.json",
      "ruby -pe 'gsub(/a/,\"b\")' spec/lock.json", "vim spec/lock.json", "vim -c 'set wrap' spec/lock.json",
      "sponge", "black -", "prettier --write src/ok.ts",
    ]) expect(kind(command)).toBe("allow");
  });
});
