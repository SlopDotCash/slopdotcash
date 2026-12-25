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

describe("shellWrites database clients", () => {
  it("counts where a sqlite3, duckdb, psql, mysql, clickhouse, cqlsh, sqlcmd, bcp or mongoexport run puts its results", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["sqlite3 app.db \".output gen/f\"", ["/repo/gen/f"]],
    ["sqlite3 app.db \".once gen/f\" \"select 1\"", ["/repo/gen/f"]],
    ["sqlite3 app.db \".backup gen/backup.db\"", ["/repo/gen/backup.db"]],
    ["sqlite3 app.db \".backup main gen/backup.db\"", ["/repo/gen/backup.db"]],
    ["sqlite3 app.db \".save gen/saved.db\"", ["/repo/gen/saved.db"]],
    ["sqlite3 app.db \".clone gen/clone.db\"", ["/repo/gen/clone.db"]],
    ["sqlite3 app.db '.output \"gen/my file\"'", ["/repo/gen/my file"]],
    ["sqlite3 app.db \".output 'gen/my file'\"", ["/repo/gen/my file"]],
    ["sqlite3 app.db '.backup main \"gen/my backup.db\"'", ["/repo/gen/my backup.db"]],
    ["sqlite3 app.db '.backup \"gen/my backup.db\"'", ["/repo/gen/my backup.db"]],
    ["sqlite3 app.db '.clone \"gen/my clone.db\"'", ["/repo/gen/my clone.db"]],
    ["duckdb app.db '.output \"gen/my file\"'", ["/repo/gen/my file"]],
    ["sqlite3 -cmd \".output gen/f\" app.db \"select 1\"", ["/repo/gen/f"]],
    ["sqlite3 -batch -init gen/init.sql -cmd \".output gen/f\" app.db", ["/repo/gen/f"]],
    ["sqlite3 -separator gen app.db \".output gen/f\"", ["/repo/gen/f"]],
    ["sqlite3 app.db \"vacuum into 'gen/f.db'\"", ["/repo/gen/f.db"]],
    ["sqlite3 app.db \"attach 'gen/other.db' as other\"", ["/repo/gen/other.db"]],
    ["sqlite3 :memory: \".output gen/f\"", ["/repo/gen/f"]],
    ["sqlite3 app.db \".mode csv\n.output gen/f\nselect 1\"", ["/repo/gen/f"]],
    ["duckdb app.db \"copy t to 'gen/f.parquet'\"", ["/repo/gen/f.parquet"]],
    ["duckdb app.db \"copy (select * from t) to 'gen/f.csv' (header, delimiter ',')\"", ["/repo/gen/f.csv"]],
    ["duckdb app.db \"export database 'gen/dump'\"", ["/repo/gen/dump"]],
    ["duckdb -c \"copy t to 'gen/f.csv'\" app.db", ["/repo/gen/f.csv"]],
    ["duckdb -csv -init gen/init.sql app.db \".output gen/f\"", ["/repo/gen/f"]],
    ["duckdb app.db \"attach 'gen/other.db' as other\"", ["/repo/gen/other.db"]],
    ["psql -o gen/f -c 'select 1'", ["/repo/gen/f"]],
    ["psql --output=gen/f -c 'select 1'", ["/repo/gen/f"]],
    ["psql --output gen/f app", ["/repo/gen/f"]],
    ["psql --out gen/f -c 'select 1'", ["/repo/gen/f"]],
    ["psql --outp gen/f -c 'select 1'", ["/repo/gen/f"]],
    ["psql --out=gen/f -c 'select 1'", ["/repo/gen/f"]],
    ["psql --hos gen --out gen/f -c 'select 1'", ["/repo/gen/f"]],
    ["psql --comm \"\\copy t to 'gen/f.csv'\"", ["/repo/gen/f.csv"]],
    ["mysql --resu=gen/f -e 'select 1'", ["/repo/gen/f"]],
    ["mongoexport -d app -c t --ou gen/f.json", ["/repo/gen/f.json"]],
    ["psql -h gen -d app -L gen/log.txt -c 'select 1'", ["/repo/gen/log.txt"]],
    ["psql --log-file=gen/log.txt app", ["/repo/gen/log.txt"]],
    ["psql -c \"\\copy t to 'gen/f.csv'\"", ["/repo/gen/f.csv"]],
    ["psql -c \"copy t to 'gen/f.csv' with csv header\"", ["/repo/gen/f.csv"]],
    ["psql -c \"\\o gen/f\"", ["/repo/gen/f"]],
    ["psql -c \"select 1 \\g gen/f\"", ["/repo/gen/f"]],
    ["psql -At -v gen=1 -o gen/f -c 'select 1'", ["/repo/gen/f"]],
    ["psql -o gen/a -c \"\\copy t to 'gen/b.csv'\"", ["/repo/gen/a","/repo/gen/b.csv"]],
    ["mysql --result-file=gen/f -e 'select 1'", ["/repo/gen/f"]],
    ["mysql --result-file gen/f app", ["/repo/gen/f"]],
    ["mysql --tee=gen/log.txt app", ["/repo/gen/log.txt"]],
    ["mysql -h gen -e \"select * into outfile 'gen/f'\"", ["/repo/gen/f"]],
    ["mysql -e \"select data into dumpfile 'gen/f' from t\"", ["/repo/gen/f"]],
    ["mariadb --host=gen --result-file gen/f -e 'select 1'", ["/repo/gen/f"]],
    ["mysql -psecret --result-file gen/f -e 'select 1'", ["/repo/gen/f"]],
    ["mysql -result-file gen/f -e 'select 1'", ["/repo/gen/f"]],
    ["clickhouse-client -q \"select * into outfile 'gen/f'\"", ["/repo/gen/f"]],
    ["clickhouse-client --host gen --query \"select * into outfile 'gen/f' format csv\"", ["/repo/gen/f"]],
    ["clickhouse local -q \"select * into outfile 'gen/f'\"", ["/repo/gen/f"]],
    ["cqlsh -e \"copy ks.t to 'gen/f.csv'\"", ["/repo/gen/f.csv"]],
    ["cqlsh --execute \"copy ks.t (a, b) to 'gen/f.csv'\"", ["/repo/gen/f.csv"]],
    ["sqlcmd -S srv -d app -i gen/in.sql -o gen/out.txt", ["/repo/gen/out.txt"]],
    ["sqlcmd -Ssrv -Q 'select 1' -o gen/out.txt", ["/repo/gen/out.txt"]],
    ["bcp t out gen/f.dat -S srv -T", ["/repo/gen/f.dat"]],
    ["bcp \"select * from t\" queryout gen/f.dat -S srv -T", ["/repo/gen/f.dat"]],
    ["bcp t out gen/f.dat -S srv -T -e gen/err.txt -o gen/log.txt", ["/repo/gen/f.dat","/repo/gen/err.txt","/repo/gen/log.txt"]],
    ["bcp t format nul -f gen/fmt.xml -S srv -T", ["/repo/gen/fmt.xml"]],
    ["mongoexport -d app -c t --out gen/f.json", ["/repo/gen/f.json"]],
    ["mongoexport -d app -c t -o gen/f.json", ["/repo/gen/f.json"]],
    ["mongoexport --db app --collection t --query '{\"x\": \"gen\"}' --out=gen/f.json", ["/repo/gen/f.json"]],
    ["mongoexport -d app -c t -out gen/f.json", ["/repo/gen/f.json"]],
    ["pgcli --logfile gen/pg.log app", ["/repo/gen/pg.log"]],
    ["mycli -l gen/my.log app", ["/repo/gen/my.log"]],
    ["litecli --logfile=gen/lite.log app.db", ["/repo/gen/lite.log"]],
    ["pnpm exec psql -o gen/f -c 'select 1'", ["/repo/gen/f"]],
    ["uv run sqlite3 app.db \".output gen/f\"", ["/repo/gen/f"]],
    ["busybox sqlite3 app.db \".output gen/f\"", ["/repo/gen/f"]],
    ["sudo mysql --result-file gen/f -e 'select 1'", ["/repo/gen/f"]],
    ["cd gen && psql -o f -c 'select 1'", ["/repo/gen/f"]],
    ["sqlite3 app.db \"select * from t\"", []],
    ["sqlite3 app.db \".dump\"", []],
    ["sqlite3 app.db \".import gen/in.csv t\"", []],
    ["sqlite3 app.db \".read gen/script.sql\"", []],
    ["sqlite3 app.db \".output stdout\" \"select 1\"", []],
    ["sqlite3 -init gen/init.sql app.db \"select 1\"", []],
    ["sqlite3 --version", []],
    ["sqlite3 app.db \"attach ':memory:' as other\"", []],
    ["sqlite3 app.db \"attach 'file:gen/app.db?mode=ro' as other\"", []],
    ["duckdb app.db \"copy t from 'gen/in.csv'\"", []],
    ["duckdb app.db \"select * from 'gen/f.parquet'\"", []],
    ["psql -h gen -d app -c 'select 1'", []],
    ["psql -f gen/script.sql app", []],
    ["psql -c \"copy t from 'gen/in.csv'\"", []],
    ["psql -c \"copy t to stdout\"", []],
    ["psql -o - -c 'select 1'", []],
    ["psql --help", []],
    ["psql --f gen/f -c 'select 1'", []],
    ["psql --field gen/f -c 'select 1'", []],
    ["psql --out=- -c 'select 1'", []],
    ["mysql -h gen -e 'select * from t'", []],
    ["mysql -psecret -e 'select * from t'", []],
    ["clickhouse-client -q 'select * from t'", []],
    ["clickhouse server --config-file gen/config.xml", []],
    ["cqlsh -e \"copy ks.t from 'gen/in.csv'\"", []],
    ["cqlsh -f gen/script.cql", []],
    ["sqlcmd -S srv -i gen/in.sql -Q 'select 1'", []],
    ["bcp t in gen/in.dat -S srv -T", []],
    ["mongoexport -d app -c t --out=-", []],
    ["mongoexport -d app -c t", []],
    ["pgcli app", []],
    ["pnpm exec psql -c 'select 1'", []],
    ["echo psql -o gen/f", []],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
