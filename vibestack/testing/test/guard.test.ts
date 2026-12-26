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

describe('shellWrites spreadsheet and tabular-data tools (spec/contributor/workflow.md, "Story: Ship useful work through the project\'s repository")', () => {
  it("counts the file a spreadsheet or tabular-data tool writes, as shellWrites is specified to count every file a shell command line writes", () => {
    const cases: [string, string[]][] = [
    ["sc-im gen/book.sc", ["/repo/gen/book.sc"]],
    ["sc-im", ["/repo"]],
    ["sc-im --help", []],
    ["sc-im --version", []],
    ["sc gen/book.sc", ["/repo/gen/book.sc"]],
    ["sc", ["/repo"]],
    ["oleo gen/book.oleo", ["/repo/gen/book.oleo"]],
    ["oleo", ["/repo"]],
    ["oleo --help", []],
    ["pyspread gen/book.pys", ["/repo/gen/book.pys"]],
    ["pyspread", ["/repo"]],
    ["gnumeric gen/book.xlsx", ["/repo/gen/book.xlsx"]],
    ["gnumeric", ["/repo"]],
    ["gnumeric --help", []],
    ["calligrasheets gen/book.ods", ["/repo/gen/book.ods"]],
    ["calligrasheets", ["/repo"]],
    ["kspread gen/book.ksp", ["/repo/gen/book.ksp"]],
    ["kspread", ["/repo"]],
    ["visidata gen/data.csv", ["/repo"]],
    ["visidata --version", []],
    ["vd gen/data.csv", ["/repo"]],
    ["vd --help", []],
    ["csvpy gen/data.csv", ["/repo"]],
    ["csvpy --help", []],
    ["xlsx2csv gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["xlsx2csv gen/in.dat", []],
    ["csv2xlsx gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["csv2xlsx gen/in.dat", []],
    ["ods2csv gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["ods2csv gen/in.dat", []],
    ["xlsx2ods gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["xlsx2ods gen/in.dat", []],
    ["csv2ods gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["csv2ods gen/in.dat", []],
    ["xls2csv gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["xls2csv gen/in.dat", []],
    ["xls2xlsx gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["xls2xlsx gen/in.dat", []],
    ["ods2xlsx gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["ods2xlsx gen/in.dat", []],
    ["excel2csv gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["excel2csv gen/in.dat", []],
    ["csv2excel gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["csv2excel gen/in.dat", []],
    ["csv2parquet gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["csv2parquet gen/in.dat", []],
    ["parquet2csv gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["parquet2csv gen/in.dat", []],
    ["csvtotable gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["csvtotable gen/in.dat", []],
    ["csv2md gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["csv2md gen/in.dat", []],
    ["md2csv gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["md2csv gen/in.dat", []],
    ["csv2yaml gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["csv2yaml gen/in.dat", []],
    ["yaml2csv gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["yaml2csv gen/in.dat", []],
    ["csv2xml gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["csv2xml gen/in.dat", []],
    ["xml2csv gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["xml2csv gen/in.dat", []],
    ["xlsx2json gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["xlsx2json gen/in.dat", []],
    ["csv2html gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["csv2html gen/in.dat", []],
    ["csv2table gen/in.dat gen/out.dat", ["/repo/gen/out.dat"]],
    ["csv2table gen/in.dat", []],
    ["xlsx2csv -s 2 gen/book.xlsx gen/book.csv", ["/repo/gen/book.csv"]],
    ["xlsx2csv --sheet=2 gen/book.xlsx -", []],
    ["csv2json gen/data.csv gen/data.json", ["/repo/gen/data.json"]],
    ["csv2json gen/data.csv", []],
    ["csv2json -o gen/data.json gen/data.csv", ["/repo/gen/data.json"]],
    ["qsv cat rows gen/data.csv -o gen/out.csv", ["/repo/gen/out.csv"]],
    ["qsv cat rows gen/data.csv", []],
    ["qsv --help", []],
    ["qsv select name gen/data.csv --output=gen/out.csv", ["/repo/gen/out.csv"]],
    ["xan select name gen/data.csv -o gen/out.csv", ["/repo/gen/out.csv"]],
    ["xan select name gen/data.csv", []],
    ["xsv select name gen/data.csv --output gen/out.csv", ["/repo/gen/out.csv"]],
    ["xsv select name gen/data.csv", []],
    ["csvtk cut -f 1 gen/data.csv -o gen/out.csv", ["/repo/gen/out.csv"]],
    ["csvtk cut -f 1 gen/data.csv", []],
    ["csvtk stats gen/data.csv --out-file gen/out.csv", ["/repo/gen/out.csv"]],
    ["csvfix echo gen/data.csv -o gen/out.csv", ["/repo/gen/out.csv"]],
    ["csvfix echo gen/data.csv", []],
    ["tabula -o gen/out.csv gen/table.pdf", ["/repo/gen/out.csv"]],
    ["tabula gen/table.pdf", []],
    ["tabula --help", []],
    ["json2csv -i gen/data.json -o gen/data.csv", ["/repo/gen/data.csv"]],
    ["json2csv -i gen/data.json", []],
    ["mlr -I --csv sort -f name gen/data.csv", ["/repo/gen/data.csv"]],
    ["mlr --csv cat gen/data.csv", []],
    ["mlr --help", []],
    ["miller --in-place --csv cat gen/data.csv", ["/repo/gen/data.csv"]],
    ["miller --csv cat gen/data.csv", []],
    ["csvsql --db sqlite:///gen/app.db --insert gen/data.csv", ["/repo/gen/app.db"]],
    ["csvsql gen/data.csv", []],
    ["csvsql --query select gen/data.csv", []],
    ["csvclean gen/data.csv", ["/repo/gen/data_out.csv", "/repo/gen/data_err.csv"]],
    ["csvclean --dry-run gen/data.csv", []],
    ["csvclean -n gen/data.csv", []],
    ["csvclean --help", []],
    ["csvclean --version", []],
    ["csvclean", ["/repo/stdin_out.csv", "/repo/stdin_err.csv"]],
    ["csvclean -", ["/repo/stdin_out.csv", "/repo/stdin_err.csv"]],
    ["csvclean gen/data", ["/repo/gen/data_out.csv", "/repo/gen/data_err.csv"]],
    ["csvclean gen/data.tsv", ["/repo/gen/data_out.csv", "/repo/gen/data_err.csv"]],
    ["csvclean -e utf-8 -K 2 gen/data.csv", ["/repo/gen/data_out.csv", "/repo/gen/data_err.csv"]],
    ["csvcut -c 1 gen/data.csv", []],
    ["csvformat gen/data.csv", []],
    ["csvgrep -c name -m alice gen/data.csv", []],
    ["csvjoin gen/a.csv gen/b.csv", []],
    ["csvjson gen/data.csv", []],
    ["csvlook gen/data.csv", []],
    ["csvsort -c name gen/data.csv", []],
    ["csvstack gen/a.csv gen/b.csv", []],
    ["csvstat gen/data.csv", []],
    ["in2csv gen/book.xlsx", []],
    ["in2csv -f xlsx gen/book.xlsx", []],
    ["sql2csv --db gen/app.db --query select", []],
    ["tsv-filter --gt 2:5 gen/data.tsv", []],
    ["tsv-select -f 1 gen/data.tsv", []],
    ["tsv-summarize --sum 2 gen/data.tsv", []],
    ["tsv-join --filter-file gen/a.tsv gen/b.tsv", []],
    ["tsv-sample -n 5 gen/data.tsv", []],
    ["tsv-uniq -f 1 gen/data.tsv", []],
    ["tsv-append gen/a.tsv gen/b.tsv", []],
    ["csv2tsv gen/data.csv", []],
    ["tsv2csv gen/data.tsv", []],
    ["datamash sum 2 gen/data.tsv", []],
    ["csvtool col 1 gen/data.csv", []],
    ["csvquote gen/data.csv", []],
    ["ssdiff gen/a.xlsx gen/b.xlsx", []],
    ["ssgrep alice gen/book.xlsx", []],
    ["parquet-tools cat gen/data.parquet", []],
    ["tabulate -f grid gen/data.csv", []],
    ["tabview gen/data.csv", []],
    ["csvview gen/data.csv", []],
    ["csview gen/data.csv", []],
    ["csvlens gen/data.csv", []],
    ["tidy-viewer gen/data.csv", []],
    ["frictionless validate gen/data.csv", []],
    ["goodtables validate gen/data.csv", []],
    ["csvlint gen/data.csv", []],
    ["csv-validator gen/data.csv", []],
    ["csvq select gen/data.csv", []],
    ["trdsql select gen/data.csv", []],
    ["octosql select gen/data.csv", []],
    ["textql -header gen/data.csv", []],
    ["q select gen/data.csv", []],
    ["csvcut --help", []],
    ["qsv cat --help", []],
    ["gnumeric --version", []],
    ["sudo gnumeric gen/book.xlsx", ["/repo/gen/book.xlsx"]],
    ["timeout 30 xlsx2csv gen/book.xlsx gen/book.csv", ["/repo/gen/book.csv"]],
    ["pnpm exec qsv cat rows gen/data.csv -o gen/out.csv", ["/repo/gen/out.csv"]],
    ["uvx csvsql --db sqlite:///gen/app.db --insert gen/data.csv", ["/repo/gen/app.db"]],
    ["busybox sc-im gen/book.sc", ["/repo/gen/book.sc"]],
    ["go run example.com/xan select name gen/data.csv -o gen/out.csv", ["/repo/gen/out.csv"]],
    ["xlsx2csv gen/book.xlsx gen/book.csv > gen/log.txt", ["/repo/gen/log.txt", "/repo/gen/book.csv"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
