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

describe("formatter commands", () => {
  it("counts the files a flag-switched formatter or linter rewrites", () => {
    expect(shellWrites("prettier --write gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("prettier -w spec/lock.json src/f.ts", "/repo")).toEqual(["/repo/spec/lock.json", "/repo/src/f.ts"]);
    expect(shellWrites("eslint --fix gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("biome format --write gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("biome check --write --unsafe gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("oxlint --fix gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("stylelint --fix gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("markdownlint --fix gen/f.md", "/repo")).toEqual(["/repo/gen/f.md"]);
    expect(shellWrites("gofmt -w gen/f.go", "/repo")).toEqual(["/repo/gen/f.go"]);
    expect(shellWrites("clang-format -i gen/f.cc", "/repo")).toEqual(["/repo/gen/f.cc"]);
    expect(shellWrites("shfmt -w gen/f.sh", "/repo")).toEqual(["/repo/gen/f.sh"]);
    expect(shellWrites("autopep8 --in-place gen/f.py", "/repo")).toEqual(["/repo/gen/f.py"]);
    expect(shellWrites("rubocop -a gen/f.rb", "/repo")).toEqual(["/repo/gen/f.rb"]);
    expect(shellWrites("ktlint -F gen/F.kt", "/repo")).toEqual(["/repo/gen/F.kt"]);
    expect(shellWrites("elm-format --yes gen/F.elm", "/repo")).toEqual(["/repo/gen/F.elm"]);
    expect(shellWrites("ormolu --mode inplace gen/F.hs", "/repo")).toEqual(["/repo/gen/F.hs"]);
  });

  it("counts the files a by-default formatter rewrites, subcommands included", () => {
    expect(shellWrites("black gen/f.py", "/repo")).toEqual(["/repo/gen/f.py"]);
    expect(shellWrites("isort gen/f.py", "/repo")).toEqual(["/repo/gen/f.py"]);
    expect(shellWrites("ruff format gen/f.py", "/repo")).toEqual(["/repo/gen/f.py"]);
    expect(shellWrites("ruff check --fix gen/f.py", "/repo")).toEqual(["/repo/gen/f.py"]);
    expect(shellWrites("rustfmt gen/f.rs", "/repo")).toEqual(["/repo/gen/f.rs"]);
    expect(shellWrites("taplo fmt gen/f.toml", "/repo")).toEqual(["/repo/gen/f.toml"]);
    expect(shellWrites("dprint fmt gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("deno fmt gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("deno lint --fix gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("php-cs-fixer fix gen/f.php", "/repo")).toEqual(["/repo/gen/f.php"]);
    expect(shellWrites("pint gen/f.php", "/repo")).toEqual(["/repo/gen/f.php"]);
    expect(shellWrites("swiftformat gen/F.swift", "/repo")).toEqual(["/repo/gen/F.swift"]);
    expect(shellWrites("scalafmt gen/F.scala", "/repo")).toEqual(["/repo/gen/F.scala"]);
    expect(shellWrites("mix format gen/f.ex", "/repo")).toEqual(["/repo/gen/f.ex"]);
  });

  it("sees through runners, module forms and binary paths, but not script names", () => {
    expect(shellWrites("npx prettier --write gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("pnpm exec eslint --fix gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("pnpm prettier --write gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("pnpm --filter app exec eslint --fix gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("uv run ruff format gen/f.py", "/repo")).toEqual(["/repo/gen/f.py"]);
    expect(shellWrites("bundle exec rubocop -A gen/f.rb", "/repo")).toEqual(["/repo/gen/f.rb"]);
    expect(shellWrites("python3 -m black gen/f.py", "/repo")).toEqual(["/repo/gen/f.py"]);
    expect(shellWrites("./node_modules/.bin/prettier --write gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("pnpm run format", "/repo")).toEqual([]);
    expect(shellWrites("deno run gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("biome ci gen/f.ts", "/repo")).toEqual([]);
  });

  it("counts nothing for a check, a diff, a dry run, stdin or --help", () => {
    expect(shellWrites("prettier gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("prettier --check gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("eslint gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("eslint --fix-dry-run gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("eslint --stdin --fix --stdin-filename gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("biome format gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("black --check gen/f.py", "/repo")).toEqual([]);
    expect(shellWrites("isort --check-only gen/f.py", "/repo")).toEqual([]);
    expect(shellWrites("ruff format --check gen/f.py", "/repo")).toEqual([]);
    expect(shellWrites("ruff check --fix --diff gen/f.py", "/repo")).toEqual([]);
    expect(shellWrites("gofmt -d gen/f.go", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --check gen/f.rs", "/repo")).toEqual([]);
    expect(shellWrites("rustfmt --emit stdout gen/f.rs", "/repo")).toEqual([]);
    expect(shellWrites("clang-format -i --dry-run gen/f.cc", "/repo")).toEqual([]);
    expect(shellWrites("deno fmt --check gen/f.ts", "/repo")).toEqual([]);
    expect(shellWrites("php-cs-fixer fix --dry-run gen/f.php", "/repo")).toEqual([]);
    expect(shellWrites("pint --test gen/f.php", "/repo")).toEqual([]);
    expect(shellWrites("swiftformat --lint gen/F.swift", "/repo")).toEqual([]);
    expect(shellWrites("black -", "/repo")).toEqual([]);
    expect(shellWrites("prettier --help", "/repo")).toEqual([]);
  });

  it("skips option values and negated globs, and reads operands after --", () => {
    expect(shellWrites("prettier --write --ignore-path gen/f.ts src/f.ts", "/repo")).toEqual(["/repo/src/f.ts"]);
    expect(shellWrites("prettier --write '!gen/**' src/f.ts", "/repo")).toEqual(["/repo/src/f.ts"]);
    expect(shellWrites("black --exclude gen/f.py src/f.py", "/repo")).toEqual(["/repo/src/f.py"]);
    expect(shellWrites("biome format --write --formatter-indent-width 4 gen/f.ts", "/repo")).toEqual(["/repo/gen/f.ts"]);
    expect(shellWrites("swiftformat --exclude gen/F.swift src/F.swift", "/repo")).toEqual(["/repo/src/F.swift"]);
    expect(shellWrites("prettier --write -- -weird.ts", "/repo")).toEqual(["/repo/-weird.ts"]);
  });

  it("counts report files and generated todo files a formatter writes", () => {
    expect(shellWrites("eslint --output-file gen/report.txt src/f.ts", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("eslint --fix -o gen/report.txt src/f.ts", "/repo")).toEqual(["/repo/src/f.ts", "/repo/gen/report.txt"]);
    expect(shellWrites("elm-format --output gen/out.elm src/F.elm", "/repo")).toEqual(["/repo/gen/out.elm"]);
    expect(shellWrites("rubocop --auto-gen-config", "/repo")).toEqual(["/repo/.rubocop_todo.yml"]);
    expect(shellWrites("standardrb --generate-todo", "/repo")).toEqual(["/repo/.standard_todo.yml"]);
  });

  it("asks before a formatter rewrites recorded evidence", () => {
    expect(decide({ tool: "Bash", command: "prettier --write test/traces/run.json", cwd: "/repo" }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "black test/traces/run.json", cwd: "/repo" }).kind).toBe("ask");
    expect(decide({ tool: "Bash", command: "prettier --check test/traces/run.json", cwd: "/repo" }).kind).toBe("allow");
    expect(decide({ tool: "Bash", command: "prettier --write src/f.ts", cwd: "/repo" }).kind).toBe("allow");
  });
});
