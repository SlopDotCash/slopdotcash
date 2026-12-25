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

describe("shellWrites load or performance tools", () => {
  it("counts the file a load or performance tool writes", () => {
    expect(shellWrites("k6 run --out json=gen/results.json script.js", "/repo")).toEqual(["/repo/gen/results.json"]);
    expect(shellWrites("k6 run --summary-export gen/summary.json script.js", "/repo")).toEqual(["/repo/gen/summary.json"]);
    expect(shellWrites("jmeter -n -t plan.jmx -l gen/results.jtl -e -o gen/report", "/repo")).toEqual(["/repo/gen/results.jtl", "/repo/gen/report"]);
    expect(shellWrites("locust --headless -u 10 -r 1 --host https://example.com --csv gen/load --html gen/report.html", "/repo")).toEqual(["/repo/gen/load", "/repo/gen/report.html"]);
    expect(shellWrites("hyperfine --export-json gen/bench.json 'sleep 1'", "/repo")).toEqual(["/repo/gen/bench.json"]);
    expect(shellWrites("artillery run --output gen/report.json load.yml", "/repo")).toEqual(["/repo/gen/report.json"]);
    expect(shellWrites("ab -n 100 -c 10 -g gen/plot.tsv -e gen/percentiles.csv https://example.com/", "/repo")).toEqual(["/repo/gen/plot.tsv", "/repo/gen/percentiles.csv"]);
    expect(shellWrites("vegeta attack -rate=50 -duration=10s -output=gen/results.bin", "/repo")).toEqual(["/repo/gen/results.bin"]);
    expect(shellWrites("iperf3 -c example.com --logfile gen/iperf.log", "/repo")).toEqual(["/repo/gen/iperf.log"]);
    expect(shellWrites("siege --log=gen/siege.log https://example.com/", "/repo")).toEqual(["/repo/gen/siege.log"]);
    expect(shellWrites("perf record -o gen/perf.data ./app", "/repo")).toEqual(["/repo/gen/perf.data"]);
    expect(shellWrites("valgrind --tool=callgrind --callgrind-out-file=gen/callgrind.out ./app", "/repo")).toEqual(["/repo/gen/callgrind.out"]);
    expect(shellWrites("sudo k6 run --out csv=gen/results.csv script.js", "/repo")).toEqual(["/repo/gen/results.csv"]);
    expect(shellWrites("cd gen && hyperfine --export-markdown bench.md 'sleep 1'", "/repo")).toEqual(["/repo/gen/bench.md"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("k6 run script.js", "/repo")).toEqual([]);
    expect(shellWrites("k6 --help", "/repo")).toEqual([]);
    expect(shellWrites("hyperfine 'sleep 1'", "/repo")).toEqual([]);
    expect(shellWrites("ab -n 10 https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("jmeter -n -t plan.jmx", "/repo")).toEqual([]);
    expect(shellWrites("perf report", "/repo")).toEqual([]);
    expect(shellWrites("k6 run --out json=- script.js", "/repo")).toEqual([]);
    expect(shellWrites("k6 run --out json=$OUT/results.json script.js", "/repo")).toEqual([]);
  });
});
