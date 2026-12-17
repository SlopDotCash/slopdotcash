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

describe("shellWrites sequelize", () => {
  it("counts the directories a sequelize generator run writes", () => {
    expect(shellWrites("sequelize-cli migration:generate --name x --migrations-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sequelize-cli migration:create --name x --migrations-path=gen/migrations", "/repo")).toEqual(["/repo/gen/migrations"]);
    expect(shellWrites("sequelize-cli seed:generate --name x --seeders-path test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("sequelize-cli seed:create --name x --seeders-path=.spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("sequelize-cli model:generate --name User --models-path gen/models --migrations-path gen/migrations", "/repo")).toEqual(["/repo/gen/models", "/repo/gen/migrations"]);
    expect(shellWrites("sequelize-cli model:create --name User --migrations-path gen/migrations --models-path gen/models", "/repo")).toEqual(["/repo/gen/models", "/repo/gen/migrations"]);
    expect(shellWrites("sequelize-cli model:generate --name User --models-path gen/models", "/repo")).toEqual(["/repo/gen/models"]);
    expect(shellWrites("npx sequelize-cli migration:generate --name x --migrations-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec sequelize migration:generate --name x --migrations-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx sequelize-cli migration:generate --name x --migrations-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd apps/app && sequelize-cli migration:generate --name x --migrations-path ../../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sequelize-cli migration:generate --name x --migrations-path first --migrations-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sequelize-cli --env production --config config.js migration:generate --name x --migrations-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sequelize-cli migration:generate --name x --options-path opts.js --url postgres://db.example/app --migrations-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sequelize-cli model:generate --name User --attributes name:string,age:integer --underscored --models-path gen/models", "/repo")).toEqual(["/repo/gen/models"]);
    expect(shellWrites("sequelize-cli migration:generate --name x --migrations-path /tmp/gen", "/repo")).toEqual(["/tmp/gen"]);
    expect(shellWrites("sequelize-cli migration:generate --name x --help=false --migrations-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("sequelize-cli --migrations-path gen migration:generate --name x", "/repo")).toEqual(["/repo/gen"]);
  });
  it("does not count read-only, irrelevant or valueless sequelize options", () => {
    expect(shellWrites("sequelize-cli migration:generate --name x", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli seed:generate --name x", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli model:generate --name User --attributes name:string", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli db:migrate --migrations-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli db:migrate:status --migrations-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli db:seed:all --seeders-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli migration:generate --name x --seeders-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli seed:generate --name x --migrations-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli model:generate --name User --seeders-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli migration:generate --name x --help --migrations-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli migration:generate --name x -h --migrations-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli --version migration:generate --migrations-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli migration:generate --name x -- --migrations-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli migration:generate --name x --migrations-path", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli migration:generate --name x --migrations-path --force", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli migration:generate --name x --migrations-path=", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli --config=--migrations-path migration:generate --name x", "/repo")).toEqual([]);
    expect(shellWrites("echo sequelize-cli migration:generate --name x --migrations-path gen", "/repo")).toEqual([]);
    expect(shellWrites("sequelize-cli init --migrations-path gen", "/repo")).toEqual([]);
  });
});
