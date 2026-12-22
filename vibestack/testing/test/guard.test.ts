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

describe("shellWrites load and performance tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a load or performance tool writes, and nothing for list, search, verify, restore, help or neighbouring-family runs", () => {
    expect(shellWrites("plow -c 20 -d 30s --output-errors gen/errors.log https://example.com/", "/repo")).toEqual(["/repo/gen/errors.log"]);
    expect(shellWrites("plow --history --history-dir gen/history -c 10 https://example.com/", "/repo")).toEqual(["/repo/gen/history"]);
    expect(shellWrites("plow -c 20 -d 30s https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("plow --history-dir gen/history https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("fortio load -qps 50 -c 4 -t 30s -json gen/fortio.json https://example.com/", "/repo")).toEqual(["/repo/gen/fortio.json"]);
    expect(shellWrites("fortio load -n 500 -json=gen/fortio.json https://example.com/", "/repo")).toEqual(["/repo/gen/fortio.json"]);
    expect(shellWrites("fortio load -qps 50 -c 4 https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("fortio server -http-port 8080", "/repo")).toEqual([]);
    expect(shellWrites("fortio curl https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("ghz --insecure --proto gen/svc.proto --call pkg.Svc/Method -O json -o gen/ghz.json localhost:50051", "/repo")).toEqual(["/repo/gen/ghz.json"]);
    expect(shellWrites("ghz --proto gen/svc.proto --call pkg.Svc/Method --output gen/ghz.html --format html localhost:50051", "/repo")).toEqual(["/repo/gen/ghz.html"]);
    expect(shellWrites("ghz --proto gen/svc.proto --call pkg.Svc/Method localhost:50051", "/repo")).toEqual([]);
    expect(shellWrites("slowhttptest -c 1000 -H -g -o gen/slowhttp -i 10 -r 200 -u https://example.com/", "/repo")).toEqual(["/repo/gen/slowhttp.html","/repo/gen/slowhttp.csv"]);
    expect(shellWrites("slowhttptest -H -g -u https://example.com/", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("slowhttptest -H -o gen/slowhttp -u https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("slowhttptest -H -u https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("h2load -n 1000 -c 10 --log-file=gen/h2.log https://example.com/", "/repo")).toEqual(["/repo/gen/h2.log"]);
    expect(shellWrites("h2load -n 1000 --output-file gen/h2.json https://example.com/", "/repo")).toEqual(["/repo/gen/h2.json"]);
    expect(shellWrites("h2load -n 1000 -c 10 https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("nghttpx -b 127.0.0.1,8080 --accesslog-file=gen/access.log --errorlog-file=gen/error.log gen/key.pem gen/cert.pem", "/repo")).toEqual(["/repo/gen/access.log","/repo/gen/error.log"]);
    expect(shellWrites("nghttpx -b 127.0.0.1,8080 --frontend-no-tls", "/repo")).toEqual([]);
    expect(shellWrites("sockperf ping-pong -i 127.0.0.1 -m 64 --full-log gen/sock.csv", "/repo")).toEqual(["/repo/gen/sock.csv"]);
    expect(shellWrites("sockperf tp -i 127.0.0.1 --full-log=gen/sock.csv", "/repo")).toEqual(["/repo/gen/sock.csv"]);
    expect(shellWrites("sockperf ping-pong -i 127.0.0.1 -m 64", "/repo")).toEqual([]);
    expect(shellWrites("sockperf server -i 127.0.0.1", "/repo")).toEqual([]);
    expect(shellWrites("sysbench fileio --file-total-size=64M --file-num=4 prepare", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("sysbench fileio --file-total-size=64M --file-test-mode=rndrw run", "/repo")).toEqual([]);
    expect(shellWrites("sysbench fileio cleanup", "/repo")).toEqual([]);
    expect(shellWrites("sysbench cpu --cpu-max-prime=20000 run", "/repo")).toEqual([]);
    expect(shellWrites("stress-ng --cpu 4 --timeout 30s --yaml gen/stress.yaml", "/repo")).toEqual(["/repo/gen/stress.yaml"]);
    expect(shellWrites("stress-ng --vm 2 --log-file gen/stress.log --timeout 30s", "/repo")).toEqual(["/repo/gen/stress.log"]);
    expect(shellWrites("stress-ng --hdd 2 --temp-path gen/tmp --timeout 30s", "/repo")).toEqual(["/repo/gen/tmp"]);
    expect(shellWrites("stress-ng --cpu 4 --timeout 30s --metrics-brief", "/repo")).toEqual([]);
    expect(shellWrites("stress-ng --cpu 4 --yaml gen/stress.yaml --dry-run", "/repo")).toEqual([]);
    expect(shellWrites("fl-build-report --html -o gen/report gen/bench.xml", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("fl-build-report --html gen/bench.xml", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("fl-build-report gen/bench.xml", "/repo")).toEqual([]);
    expect(shellWrites("fl-run-test --dump-directory=gen/dump gen/test_Simple.py Simple.test_simple", "/repo")).toEqual(["/repo/gen/dump"]);
    expect(shellWrites("fl-run-test gen/test_Simple.py Simple.test_simple", "/repo")).toEqual([]);
    expect(shellWrites("iperf -c 127.0.0.1 -t 10 -o gen/iperf.txt", "/repo")).toEqual(["/repo/gen/iperf.txt"]);
    expect(shellWrites("iperf -s -p 5001", "/repo")).toEqual([]);
    expect(shellWrites("iperf2 -c 127.0.0.1 --output gen/iperf.txt", "/repo")).toEqual(["/repo/gen/iperf.txt"]);
    expect(shellWrites("memtier_benchmark -s 127.0.0.1 -c 10 -t 4 --out-file gen/memtier.csv", "/repo")).toEqual(["/repo/gen/memtier.csv"]);
    expect(shellWrites("memtier_benchmark --json-out-file=gen/memtier.json --client-stats gen/clients.csv", "/repo")).toEqual(["/repo/gen/memtier.json","/repo/gen/clients.csv"]);
    expect(shellWrites("memtier_benchmark -s 127.0.0.1 -c 10 -t 4", "/repo")).toEqual([]);
    expect(shellWrites("cassandra-stress write n=100000 -mode native cql3 -log file=gen/load.log", "/repo")).toEqual(["/repo/gen/load.log"]);
    expect(shellWrites("cassandra-stress mixed n=100000 -log level=debug file=gen/mixed.log hdrfile=gen/mixed.hdr", "/repo")).toEqual(["/repo/gen/mixed.log","/repo/gen/mixed.hdr"]);
    expect(shellWrites("cassandra-stress write n=100000 -node 127.0.0.1", "/repo")).toEqual([]);
    expect(shellWrites("cassandra-stress print uniform", "/repo")).toEqual([]);
    expect(shellWrites("flent rrul -l 60 -H 127.0.0.1 -o gen/rrul.png", "/repo")).toEqual(["/repo/gen/rrul.png"]);
    expect(shellWrites("flent rrul -l 60 -H 127.0.0.1 --data-dir gen/data", "/repo")).toEqual(["/repo/gen/data"]);
    expect(shellWrites("flent rrul -l 60 -H 127.0.0.1", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("flent -i gen/rrul.flent.gz -f stats", "/repo")).toEqual([]);
    expect(shellWrites("flent --list-tests", "/repo")).toEqual([]);
    expect(shellWrites("iozone -a -b gen/iozone.xls", "/repo")).toEqual(["/repo/gen/iozone.xls","/repo/iozone.tmp"]);
    expect(shellWrites("iozone -s 64M -r 4k -f gen/testfile", "/repo")).toEqual(["/repo/gen/testfile"]);
    expect(shellWrites("iozone -a", "/repo")).toEqual(["/repo/iozone.tmp"]);
    expect(shellWrites("geekbench6 --cpu --no-upload --save gen/result.gb6", "/repo")).toEqual(["/repo/gen/result.gb6"]);
    expect(shellWrites("geekbench6 --export-json gen/result.json --export-csv gen/result.csv", "/repo")).toEqual(["/repo/gen/result.json","/repo/gen/result.csv"]);
    expect(shellWrites("geekbench6 --load gen/result.gb6", "/repo")).toEqual([]);
    expect(shellWrites("geekbench6 --cpu", "/repo")).toEqual([]);
    expect(shellWrites("geekbench5 --export-html gen/result.html", "/repo")).toEqual(["/repo/gen/result.html"]);
    expect(shellWrites("banff --save gen/result.gbai", "/repo")).toEqual(["/repo/gen/result.gbai"]);
    expect(shellWrites("timeout 60 ghz --proto gen/svc.proto --call pkg.Svc/Method -o gen/ghz.json localhost:50051", "/repo")).toEqual(["/repo/gen/ghz.json"]);
    expect(shellWrites("sudo stress-ng --cpu 2 --yaml gen/stress.yaml", "/repo")).toEqual(["/repo/gen/stress.yaml"]);
    expect(shellWrites("ghz --proto gen/svc.proto --call pkg.Svc/Method -o $OUT localhost:50051", "/repo")).toEqual([]);
    expect(shellWrites("fortio load -json gen/*.json https://example.com/", "/repo")).toEqual([]);
    expect(shellWrites("plow --help", "/repo")).toEqual([]);
    expect(shellWrites("h2load --help", "/repo")).toEqual([]);
  });
});
