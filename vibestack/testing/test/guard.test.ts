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

describe("shellWrites load-performance", () => {
  it("counts the file a load or performance tool writes, and only that file", () => {
    expect(shellWrites("k6 run --out json=gen/results.json script.js", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("locust -f locustfile.py --csv gen/stats --html gen/report.html", "/repo")).toEqual(["/repo/gen/stats", "/repo/gen/report.html"]);
    expect(shellWrites("jmeter -n -t plan.jmx -l gen/results.jtl -e -o gen/report", "/repo")).toEqual(["/repo/gen/results.jtl", "/repo/gen/report"]);
    expect(shellWrites("ab -e gen/percentiles.csv -g gen/gnuplot.tsv -n 100 https://example.com/", "/repo")).toEqual(["/repo/gen/percentiles.csv", "/repo/gen/gnuplot.tsv"]);
    expect(shellWrites("siege --log=gen/siege.log https://example.com", "/repo")).toEqual(["/repo/gen/siege.log"]);
    expect(shellWrites("vegeta attack -targets targets.txt -output gen/results.bin", "/repo")).toEqual(["/repo/gen/results.bin"]);
    expect(shellWrites("gatling -s Simulation -rf gen/results", "/repo")).toEqual(["/repo/gen/results"]);
    expect(shellWrites("artillery run --output gen/report.json scenario.yml", "/repo")).toEqual(["/repo/gen/report.json"]);
    expect(shellWrites("hyperfine --export-json gen/bench.json make", "/repo")).toEqual(["/repo/gen/bench.json"]);
    expect(shellWrites("perf record -o gen/perf.data ./app", "/repo")).toEqual(["/repo/gen/perf.data"]);
    expect(shellWrites("py-spy record -o gen/flame.svg -- python app.py", "/repo")).toEqual(["/repo/gen/flame.svg"]);
    expect(shellWrites("memray run -o gen/mem.bin app.py", "/repo")).toEqual(["/repo/gen/mem.bin"]);
    expect(shellWrites("valgrind --log-file=gen/valgrind.log ./app", "/repo")).toEqual(["/repo/gen/valgrind.log"]);
    expect(shellWrites("strace -o gen/trace.log ./app", "/repo")).toEqual(["/repo/gen/trace.log"]);
    expect(shellWrites("samply record -o gen/profile.json ./app", "/repo")).toEqual(["/repo/gen/profile.json"]);
    expect(shellWrites("cd gen && hyperfine --export-json bench.json make", "/repo")).toEqual(["/repo/gen/bench.json"]);
    expect(shellWrites("vegeta report gen/results.bin", "/repo")).toEqual([]);
    expect(shellWrites("k6 run script.js", "/repo")).toEqual([]);
    expect(shellWrites("k6 --out -", "/repo")).toEqual([]);
    expect(shellWrites("k6 --out /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("k6 --out https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("k6 --out $OUT", "/repo")).toEqual([]);
    expect(shellWrites("k6 --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
