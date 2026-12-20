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

describe("package managers", () => {
  it("counts the manifest, lockfile and modules a JS install rewrites", () => {
    expect(shellWrites("npm install --prefix gen lodash", "/repo")).toEqual(["/repo/gen/package.json", "/repo/gen/package-lock.json", "/repo/gen/node_modules"]);
    expect(shellWrites("cd gen && npm uninstall lodash", "/repo")).toEqual(["/repo/gen/package.json", "/repo/gen/package-lock.json", "/repo/gen/node_modules"]);
    expect(shellWrites("cd gen && npm ci", "/repo")).toEqual(["/repo/gen/node_modules"]);
    expect(shellWrites("cd gen && npm audit fix", "/repo")).toEqual(["/repo/gen/package.json", "/repo/gen/package-lock.json", "/repo/gen/node_modules"]);
    expect(shellWrites("cd gen && npm audit", "/repo")).toEqual([]);
    expect(shellWrites("pnpm --dir gen add lodash", "/repo")).toEqual(["/repo/gen/package.json", "/repo/gen/pnpm-lock.yaml", "/repo/gen/node_modules"]);
    expect(shellWrites("pnpm -Cgen remove lodash", "/repo")).toEqual(["/repo/gen/package.json", "/repo/gen/pnpm-lock.yaml", "/repo/gen/node_modules"]);
    expect(shellWrites("yarn --cwd gen add lodash", "/repo")).toEqual(["/repo/gen/package.json", "/repo/gen/yarn.lock", "/repo/gen/node_modules"]);
    expect(shellWrites("bun add --cwd gen lodash", "/repo")).toEqual(["/repo/gen/package.json", "/repo/gen/bun.lock", "/repo/gen/bun.lockb", "/repo/gen/node_modules"]);
    expect(shellWrites("cd gen && deno add npm:lodash", "/repo")).toEqual(["/repo/gen/deno.json", "/repo/gen/deno.lock"]);
    expect(shellWrites("pnpm deploy gen/app --prod", "/repo")).toEqual(["/repo/gen/app"]);
  });

  it("counts the manifest and lockfile a Rust or Go dependency change rewrites", () => {
    expect(shellWrites("cargo add --manifest-path gen/Cargo.toml serde", "/repo")).toEqual(["/repo/gen/Cargo.toml", "/repo/gen/Cargo.lock"]);
    expect(shellWrites("cd gen && cargo update", "/repo")).toEqual(["/repo/gen/Cargo.lock"]);
    expect(shellWrites("cargo vendor gen/vendor", "/repo")).toEqual(["/repo/gen/vendor"]);
    expect(shellWrites("cargo install --root gen ripgrep", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && cargo install ripgrep", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && go get example.com/x", "/repo")).toEqual(["/repo/gen/go.mod", "/repo/gen/go.sum"]);
    expect(shellWrites("go -C gen mod tidy", "/repo")).toEqual(["/repo/gen/go.mod", "/repo/gen/go.sum"]);
    expect(shellWrites("cd gen && go mod download", "/repo")).toEqual([]);
  });

  it("counts the project files and destination a Python install writes", () => {
    expect(shellWrites("pip install --target gen requests", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("python -m pip install -tgen requests", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && pip install requests", "/repo")).toEqual([]);
    expect(shellWrites("uv --project gen sync", "/repo")).toEqual(["/repo/gen/uv.lock", "/repo/gen/.venv"]);
    expect(shellWrites("cd gen && uv add requests", "/repo")).toEqual(["/repo/gen/pyproject.toml", "/repo/gen/uv.lock", "/repo/gen/.venv"]);
    expect(shellWrites("cd gen && uv pip install requests", "/repo")).toEqual(["/repo/gen/.venv"]);
    expect(shellWrites("cd gen && uv pip install --system requests", "/repo")).toEqual([]);
    expect(shellWrites("uv venv gen/.venv", "/repo")).toEqual(["/repo/gen/.venv"]);
    expect(shellWrites("poetry --directory gen install", "/repo")).toEqual(["/repo/gen/poetry.lock", "/repo/gen/.venv"]);
    expect(shellWrites("cd gen && pipenv install requests", "/repo")).toEqual(["/repo/gen/Pipfile", "/repo/gen/Pipfile.lock", "/repo/gen/.venv"]);
    expect(shellWrites("conda create -p gen/env python=3.12", "/repo")).toEqual(["/repo/gen/env"]);
    expect(shellWrites("conda install -n base numpy", "/repo")).toEqual([]);
  });

  it("counts the manifest, lockfile and vendor tree a Ruby, PHP or .NET install rewrites", () => {
    expect(shellWrites("gem install --install-dir gen rake", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && gem install rake", "/repo")).toEqual([]);
    expect(shellWrites("bundle add --gemfile=gen/Gemfile rake", "/repo")).toEqual(["/repo/gen/Gemfile", "/repo/gen/Gemfile.lock"]);
    expect(shellWrites("bundle install --path gen/vendor", "/repo")).toEqual(["/repo/Gemfile", "/repo/Gemfile.lock", "/repo/gen/vendor"]);
    expect(shellWrites("composer --working-dir=gen require a/b", "/repo")).toEqual(["/repo/gen/composer.json", "/repo/gen/composer.lock", "/repo/gen/vendor"]);
    expect(shellWrites("composer -dgen install", "/repo")).toEqual(["/repo/gen/vendor"]);
    expect(shellWrites("cd gen && composer global require laravel/installer", "/repo")).toEqual([]);
    expect(shellWrites("dotnet add gen/app.csproj package Newtonsoft.Json", "/repo")).toEqual(["/repo/gen/app.csproj"]);
    expect(shellWrites("dotnet restore gen/app.csproj", "/repo")).toEqual(["/repo/gen/obj"]);
    expect(shellWrites("dotnet tool install --tool-path gen dotnet-ef", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("nuget restore -PackagesDirectory gen/packages", "/repo")).toEqual(["/repo/gen/packages"]);
  });

  it("does not count read-only, global or dry-run forms", () => {
    expect(shellWrites("cd gen && npm list", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && npm install --dry-run lodash", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && npm install --dry-run=false lodash", "/repo")).toEqual(["/repo/gen/package.json", "/repo/gen/package-lock.json", "/repo/gen/node_modules"]);
    expect(shellWrites("cd gen && npm install -g typescript", "/repo")).toEqual([]);
    expect(shellWrites("npm install -g --prefix gen typescript", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && pnpm exec prisma generate", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && npm run build", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && cargo add --dry-run serde", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && yarn why lodash", "/repo")).toEqual([]);
  });

  it("counts a hyphenated attached short-option value as its destination", () => {
    expect(shellWrites("pip install -ttest-traces requests", "/repo")).toEqual(["/repo/test-traces"]);
    expect(shellWrites("conda create -ptest-traces python=3.12", "/repo")).toEqual(["/repo/test-traces"]);
    expect(shellWrites("composer -dtest-traces install", "/repo")).toEqual(["/repo/test-traces/vendor"]);
    expect(shellWrites("pnpm -Cgen-app add lodash", "/repo")).toEqual(["/repo/gen-app/package.json", "/repo/gen-app/pnpm-lock.yaml", "/repo/gen-app/node_modules"]);
    expect(shellWrites("composer -working-dir=gen require a/b", "/repo")).toEqual(["/repo/gen/composer.json", "/repo/gen/composer.lock", "/repo/gen/vendor"]);
    expect(shellWrites("nuget restore -PackagesDirectory gen/packages", "/repo")).toEqual(["/repo/gen/packages"]);
  });

  it("counts every destination a command names, not just the last", () => {
    expect(shellWrites("gem install -i gen/gems -n gen/bin rake", "/repo")).toEqual(["/repo/gen/gems", "/repo/gen/bin"]);
    expect(shellWrites("gem install --install-dir gen/gems --bindir gen/bin rake", "/repo")).toEqual(["/repo/gen/gems", "/repo/gen/bin"]);
  });

  it("counts the manifest a project-creating subcommand writes", () => {
    expect(shellWrites("cd gen && npm init -y", "/repo")).toEqual(["/repo/gen/package.json"]);
    expect(shellWrites("cd gen && yarn init -y", "/repo")).toEqual(["/repo/gen/package.json"]);
    expect(shellWrites("cd gen && pnpm init", "/repo")).toEqual(["/repo/gen/package.json"]);
    expect(shellWrites("cd gen && bun init -y", "/repo")).toEqual(["/repo/gen/package.json"]);
    expect(shellWrites("cd gen && cargo init", "/repo")).toEqual(["/repo/gen/Cargo.toml"]);
    expect(shellWrites("cargo new gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cd gen && go mod init example.com/x", "/repo")).toEqual(["/repo/gen/go.mod"]);
    expect(shellWrites("npm create vite@latest gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("pnpm create vite gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("npm init vite@latest gen/app", "/repo")).toEqual(["/repo/gen/app"]);
  });

  it("asks before installing into recorded evidence", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    expect(kind("cd test/traces && npm install")).toBe("ask");
    expect(kind("pip install --target test/traces requests")).toBe("ask");
    expect(kind("composer -d test/traces install")).toBe("ask");
    expect(kind("pip install -ttest/traces requests")).toBe("ask");
    expect(kind("cd test/traces && npm init -y")).toBe("ask");
    expect(kind("cd src && npm install")).toBe("allow");
  });
});
