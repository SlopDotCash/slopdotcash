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

describe("shellWrites database dumps and backups", () => {
  it("counts the file or directory every dump, backup and snapshot tool writes, through one table", () => {
    const writes: Record<string, string[]> = {
      "pg_dump -f gen/dump.sql mydb": ["/repo/gen/dump.sql"],
      "pg_dump --file=gen/dump.sql mydb": ["/repo/gen/dump.sql"],
      "pg_dump -Fc -f gen/dump.bin mydb": ["/repo/gen/dump.bin"],
      "pg_dumpall -fgen/all.sql": ["/repo/gen/all.sql"],
      "pg_restore -f gen/restore.sql dump.bin": ["/repo/gen/restore.sql"],
      "pg_basebackup -D gen/base -Fp": ["/repo/gen/base"],
      "pg_basebackup --pgdata=gen/base": ["/repo/gen/base"],
      "mysqldump -r gen/dump.sql mydb": ["/repo/gen/dump.sql"],
      "mysqldump --result-file=gen/dump.sql mydb": ["/repo/gen/dump.sql"],
      "mariadb-dump --tab=gen/tabdir mydb": ["/repo/gen/tabdir"],
      "mysqlpump --result-file gen/dump.sql": ["/repo/gen/dump.sql"],
      "psql -o gen/out.txt -c 'select 1'": ["/repo/gen/out.txt"],
      "psql --output=gen/out.txt mydb": ["/repo/gen/out.txt"],
      "mysql --tee=gen/session.log mydb": ["/repo/gen/session.log"],
      "mongodump --out gen/mongo": ["/repo/gen/mongo"],
      "mongodump -o gen/mongo": ["/repo/gen/mongo"],
      "mongodump --archive=gen/mongo.archive": ["/repo/gen/mongo.archive"],
      "bsondump --outFile=gen/out.json dump.bson": ["/repo/gen/out.json"],
      "redis-cli --rdb gen/dump.rdb": ["/repo/gen/dump.rdb"],
      "xtrabackup --backup --target-dir=gen/xtra": ["/repo/gen/xtra"],
      "mariabackup --backup --target-dir gen/maria": ["/repo/gen/maria"],
      "arangodump --output-directory gen/arango": ["/repo/gen/arango"],
      "slapcat -l gen/dump.ldif": ["/repo/gen/dump.ldif"],
      "etcdctl snapshot save gen/snap.db": ["/repo/gen/snap.db"],
      "etcdctl --endpoints=http://localhost:2379 snapshot save gen/snap.db": ["/repo/gen/snap.db"],
      "etcdctl snapshot restore snap.db --data-dir=gen/etcd": ["/repo/gen/etcd"],
      "consul snapshot save gen/consul.snap": ["/repo/gen/consul.snap"],
      "vault operator raft snapshot save gen/vault.snap": ["/repo/gen/vault.snap"],
      "neo4j-admin database dump neo4j --to-path=gen/neo": ["/repo/gen/neo"],
      "neo4j-admin dump --database=neo4j --to=gen/neo.dump": ["/repo/gen/neo.dump"],
      "influxd backup -portable gen/influx": ["/repo/gen/influx"],
      "influx backup --bucket b gen/influx": ["/repo/gen/influx"],
      'sqlite3 app.db ".backup gen/app-copy.db"': ["/repo/gen/app-copy.db"],
      'sqlite3 app.db ".output gen/out.txt" ".dump"': ["/repo/gen/out.txt"],
      'sqlite3 app.db ".once gen/once.txt" ".dump"': ["/repo/gen/once.txt"],
      [`sqlite3 app.db "VACUUM INTO 'gen/vac.db'"`]: ["/repo/gen/vac.db"],
      [`sqlite3 app.db "ATTACH DATABASE 'gen/att.db' AS att"`]: ["/repo/gen/att.db"],
      [`duckdb app.db -c "COPY t TO 'gen/t.csv'"`]: ["/repo/gen/t.csv"],
      [`duckdb app.db "EXPORT DATABASE 'gen/export'"`]: ["/repo/gen/export"],
      [`mysql -e "SELECT * INTO OUTFILE 'gen/out.csv' FROM t" mydb`]: ["/repo/gen/out.csv"],
      [`clickhouse-client --query "SELECT * FROM t INTO OUTFILE 'gen/out.csv'"`]: ["/repo/gen/out.csv"],
      [`psql -c "\\copy t to 'gen/t.csv'" mydb`]: ["/repo/gen/t.csv"],
      "cd sub && pg_dump -f ../gen/dump.sql mydb": ["/repo/gen/dump.sql"],
      "sudo pg_dump -f gen/dump.sql mydb": ["/repo/gen/dump.sql"],
      // An attached input value is consumed as a value, never scanned for an output letter.
      "mongodump -uroot --out gen/mongo": ["/repo/gen/mongo"],
      "mongodump -prootpass -dfoo -cbar --out gen/mongo": ["/repo/gen/mongo"],
      "mysqldump -S/var/run.sock -r gen/dump.sql mydb": ["/repo/gen/dump.sql"],
      "mariadb-dump -S/var/run.sock -psecret -r gen/dump.sql mydb": ["/repo/gen/dump.sql"],
      "mysqlpump -S/var/run.sock --result-file gen/dump.sql": ["/repo/gen/dump.sql"],
      "mysql -S/var/run.sock --tee=gen/session.log mydb": ["/repo/gen/session.log"],
      "psql -Ffoo -Pborder=2 -o gen/out.txt mydb": ["/repo/gen/out.txt"],
      "redis-cli -uredis://localhost:6379 --rdb gen/dump.rdb": ["/repo/gen/dump.rdb"],
      "slapcat -oldif-wrap=no -l gen/dump.ldif": ["/repo/gen/dump.ldif"],
      "mysqldump -Tgen/tab mydb": ["/repo/gen/tab"],
      // Vault global flags precede the subcommand; SQL filenames may be double-quoted.
      "vault -address=https://x:8200 operator raft snapshot save gen/vault.snap": ["/repo/gen/vault.snap"],
      "vault -address https://x:8200 -tls-skip-verify operator raft snapshot save gen/vault.snap": ["/repo/gen/vault.snap"],
      [`sqlite3 app.db 'VACUUM INTO "gen/vac.db"'`]: ["/repo/gen/vac.db"],
      [`duckdb app.db 'COPY t TO "gen/t.csv"'`]: ["/repo/gen/t.csv"],
      [`sqlite3 app.db '.backup "gen/app-copy.db"'`]: ["/repo/gen/app-copy.db"],
    };
    for (const [command, expected] of Object.entries(writes)) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });

  it("does not count a dump to stdout, an input file, a restore into a database, or a status read", () => {
    for (const command of [
      "pg_dump mydb",
      "pg_dump -f - mydb",
      "psql -f gen/input.sql mydb",
      "psql -c '-o gen/x' mydb",
      "pg_restore -d mydb dump.bin",
      "mysqldump mydb",
      "mongodump --archive",
      "mongorestore --archive=gen/mongo.archive",
      "sqlite3 app.db 'select 1'",
      'sqlite3 app.db ".output stdout" ".dump"',
      `mysql -e "SELECT * INTO @x FROM t" mydb`,
      `psql -c "COPY t FROM 'gen/in.csv'" mydb`,
      "clickhouse-client --query 'SELECT * FROM t'",
      "etcdctl snapshot status gen/snap.db",
      "consul snapshot inspect gen/consul.snap",
      "redis-cli ping",
      "neo4j-admin database load neo4j --from-path=gen/neo",
      "vault kv get operator raft snapshot save gen/vault.snap",
      "vault -address=https://x:8200 operator raft list-peers",
      `psql -c 'COPY t FROM "gen/in.csv"' mydb`,
    ]) expect(shellWrites(command, "/repo"), command).toEqual([]);
  });
});
