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

describe("shellWrites database or migration tools", () => {
  it("counts the file a database or migration tool writes", () => {
    expect(shellWrites("pg_dump -f gen/dump.sql appdb", "/repo")).toEqual(["/repo/gen/dump.sql"]);
    expect(shellWrites("pg_dumpall --file=gen/dumpall.sql", "/repo")).toEqual(["/repo/gen/dumpall.sql"]);
    expect(shellWrites("pg_restore -f gen/script.sql dump.sql", "/repo")).toEqual(["/repo/gen/script.sql"]);
    expect(shellWrites("mysqldump --result-file=gen/dump.sql appdb", "/repo")).toEqual(["/repo/gen/dump.sql"]);
    expect(shellWrites("sqlite3 gen/app.db 'create table t (id integer)'", "/repo")).toEqual(["/repo/gen/app.db"]);
    expect(shellWrites("duckdb gen/app.duckdb 'create table t (id integer)'", "/repo")).toEqual(["/repo/gen/app.duckdb"]);
    expect(shellWrites("mongodump --out gen/dump", "/repo")).toEqual(["/repo/gen/dump"]);
    expect(shellWrites("mongodump --archive=gen/dump.archive", "/repo")).toEqual(["/repo/gen/dump.archive"]);
    expect(shellWrites("mongoexport --db app --collection users --out gen/users.json", "/repo")).toEqual(["/repo/gen/users.json"]);
    expect(shellWrites("redis-cli --rdb gen/dump.rdb", "/repo")).toEqual(["/repo/gen/dump.rdb"]);
    expect(shellWrites("influx backup gen/backup", "/repo")).toEqual(["/repo/gen/backup"]);
    expect(shellWrites("psql -o gen/results.txt -c 'select 1'", "/repo")).toEqual(["/repo/gen/results.txt"]);
    expect(shellWrites("mysql --tee=gen/session.log -e 'select 1'", "/repo")).toEqual(["/repo/gen/session.log"]);
    expect(shellWrites("sqlcmd -o gen/results.txt -Q 'select 1'", "/repo")).toEqual(["/repo/gen/results.txt"]);
    expect(shellWrites("sqlpackage /Action:Export /TargetFile:gen/db.bacpac /SourceConnectionString:Server=localhost", "/repo")).toEqual(["/repo/gen/db.bacpac"]);
    expect(shellWrites("liquibase generate-changelog --changelog-file=gen/changelog.yaml", "/repo")).toEqual(["/repo/gen/changelog.yaml"]);
    expect(shellWrites("liquibase snapshot --output-file=gen/snapshot.json", "/repo")).toEqual(["/repo/gen/snapshot.json"]);
    expect(shellWrites("typeorm migration:create gen/migrations/CreateUsers", "/repo")).toEqual(["/repo/gen/migrations/CreateUsers"]);
    expect(shellWrites("atlas migrate diff --dir file://gen/migrations add_users", "/repo")).toEqual(["/repo/gen/migrations"]);
    expect(shellWrites("goose -dir gen/migrations create add_users sql", "/repo")).toEqual(["/repo/gen/migrations"]);
    expect(shellWrites("migrate create -ext sql -dir gen/migrations -seq add_users", "/repo")).toEqual(["/repo/gen/migrations"]);
    expect(shellWrites("dbmate --migrations-dir gen/migrations new add_users", "/repo")).toEqual(["/repo/gen/migrations"]);
    expect(shellWrites("surreal export --conn http://localhost:8000 gen/export.surql", "/repo")).toEqual(["/repo/gen/export.surql"]);
    expect(shellWrites("arangodump --output-directory gen/dump", "/repo")).toEqual(["/repo/gen/dump"]);
    expect(shellWrites("neo4j-admin database dump neo4j --to-path=gen/backups", "/repo")).toEqual(["/repo/gen/backups"]);
    expect(shellWrites("etcdctl snapshot save gen/snapshot.db", "/repo")).toEqual(["/repo/gen/snapshot.db"]);
    expect(shellWrites("consul snapshot save gen/snapshot.snap", "/repo")).toEqual(["/repo/gen/snapshot.snap"]);
    expect(shellWrites("vault operator raft snapshot save gen/snapshot.snap", "/repo")).toEqual(["/repo/gen/snapshot.snap"]);
    expect(shellWrites("rabbitmqctl export_definitions gen/definitions.json", "/repo")).toEqual(["/repo/gen/definitions.json"]);
    expect(shellWrites("nats stream backup ORDERS gen/backup", "/repo")).toEqual(["/repo/gen/backup"]);
    expect(shellWrites("sudo pg_dump -f gen/dump.sql appdb", "/repo")).toEqual(["/repo/gen/dump.sql"]);
    expect(shellWrites("cd gen && pg_dump -f dump.sql appdb", "/repo")).toEqual(["/repo/gen/dump.sql"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("pg_dump appdb", "/repo")).toEqual([]);
    expect(shellWrites("mysqldump appdb", "/repo")).toEqual([]);
    expect(shellWrites("sqlite3 -readonly gen/app.db 'select 1'", "/repo")).toEqual([]);
    expect(shellWrites("flyway migrate", "/repo")).toEqual([]);
    expect(shellWrites("alembic upgrade head", "/repo")).toEqual([]);
    expect(shellWrites("prisma migrate dev", "/repo")).toEqual([]);
    expect(shellWrites("redis-cli BGSAVE", "/repo")).toEqual([]);
    expect(shellWrites("psql -f schema.sql", "/repo")).toEqual([]);
  });
});
