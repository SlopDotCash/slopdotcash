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

describe("shellWrites knex", () => {
  it("counts the directory a knex migrate:make run writes", () => {
    expect(shellWrites("knex migrate:make add_users --migrations-directory gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("knex migrate:make add_users --migrations-directory=gen/migrations", "/repo")).toEqual(["/repo/gen/migrations"]);
    expect(shellWrites("knex --migrations-directory test/traces migrate:make add_users", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("npx knex migrate:make add_users --migrations-directory gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec knex migrate:make add_users --migrations-directory=.spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("pnpm dlx knex -x ts migrate:make add_users --migrations-directory gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx knex migrate:make add_users --migrations-directory gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd apps/app && knex migrate:make add_users --migrations-directory ../../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("knex migrate:make add_users --migrations-directory first --migrations-directory gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("knex --knexfile config/knexfile.js --env production migrate:make add_users --migrations-directory gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("knex --client pg --connection postgres://db migrate:make add_users --migrations-directory gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("knex migrate:make add_users --stub gen/stub.js --migrations-directory gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("knex migrate:make add_users --cwd apps/app --migrations-directory ../../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("knex migrate:make add_users --migrations-directory /repo/gen", "/work")).toEqual(["/repo/gen"]);
    expect(shellWrites("knex --esm --debug migrate:make add_users --migrations-directory gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("knex --migrations-table-name gen_migrations migrate:make add_users --migrations-directory gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count knex runs that write no migration", () => {
    expect(shellWrites("knex migrate:make add_users", "/repo")).toEqual([]);
    expect(shellWrites("knex migrate:make add_users --knexfile config/knexfile.js", "/repo")).toEqual([]);
    expect(shellWrites("knex migrate:latest --migrations-directory gen", "/repo")).toEqual([]);
    expect(shellWrites("knex migrate:rollback --migrations-directory gen", "/repo")).toEqual([]);
    expect(shellWrites("knex migrate:list --migrations-directory gen", "/repo")).toEqual([]);
    expect(shellWrites("knex seed:make add_users --migrations-directory gen", "/repo")).toEqual([]);
    expect(shellWrites("knex seed:run --migrations-directory gen", "/repo")).toEqual([]);
    expect(shellWrites("knex init --migrations-directory gen", "/repo")).toEqual([]);
    expect(shellWrites("knex --help migrate:make add_users --migrations-directory gen", "/repo")).toEqual([]);
    expect(shellWrites("knex migrate:make add_users --migrations-directory gen --help", "/repo")).toEqual([]);
    expect(shellWrites("knex -h migrate:make add_users --migrations-directory gen", "/repo")).toEqual([]);
    expect(shellWrites("knex --version migrate:make add_users --migrations-directory gen", "/repo")).toEqual([]);
    expect(shellWrites("knex migrate:make add_users -- --migrations-directory gen", "/repo")).toEqual([]);
    expect(shellWrites("knex migrate:make add_users --migrations-directory", "/repo")).toEqual([]);
    expect(shellWrites("knex migrate:make add_users --migrations-directory --esm", "/repo")).toEqual([]);
    expect(shellWrites("knex migrate:make add_users --migrations-directory=", "/repo")).toEqual([]);
    expect(shellWrites("knex --knexfile=--migrations-directory migrate:make add_users", "/repo")).toEqual([]);
    expect(shellWrites("knex --knexfile gen/knexfile.js migrate:make add_users", "/repo")).toEqual([]);
    expect(shellWrites("echo knex migrate:make add_users --migrations-directory gen", "/repo")).toEqual([]);
  });
});
