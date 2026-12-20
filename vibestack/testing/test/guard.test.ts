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

describe("shellWrites diagnostic tools", () => {
  it("counts the file a profiler, tracer, packet capture or benchmark reporter writes", () => {
    const cases: [string, string[]][] = [
    ["./app > gen/out.log", ["/repo/gen/out.log"]],
    ["./app | tee gen/out.log", ["/repo/gen/out.log"]],
    ["echo hi >> gen/out.log", ["/repo/gen/out.log"]],
    ["strace -e trace=openat -o gen/trace.log ./app", ["/repo/gen/trace.log"]],
    ["strace --output=gen/trace.log -f ./app", ["/repo/gen/trace.log"]],
    ["strace -ff -o gen/trace ./app", ["/repo/gen/trace"]],
    ["strace -p 1234 -o gen/trace.log", ["/repo/gen/trace.log"]],
    ["strace ./app", []],
    ["strace -c ./app", []],
    ["ltrace -o gen/ltrace.log ./app", ["/repo/gen/ltrace.log"]],
    ["ltrace -e malloc -o gen/ltrace.log ./app", ["/repo/gen/ltrace.log"]],
    ["ltrace ./app", []],
    ["dtrace -n syscall:::entry -o gen/dtrace.log", ["/repo/gen/dtrace.log"]],
    ["dtrace -s probe.d -o gen/dtrace.log -c ./app", ["/repo/gen/dtrace.log"]],
    ["dtrace -n syscall:::entry", []],
    ["bpftrace -e 'tracepoint:syscalls:sys_enter_openat { printf(\"%s\\n\", str(args.filename)); }' -o gen/bpf.log", ["/repo/gen/bpf.log"]],
    ["bpftrace probe.bt", []],
    ["sysdig -w gen/capture.scap", ["/repo/gen/capture.scap"]],
    ["sysdig -r gen/capture.scap", []],
    ["sysdig -r gen/capture.scap -w gen/filtered.scap proc.name=app", ["/repo/gen/filtered.scap"]],
    ["perf record -o gen/perf.data -- ./app", ["/repo/gen/perf.data"]],
    ["perf record --output=gen/perf.data -g ./app", ["/repo/gen/perf.data"]],
    ["perf record ./app", ["/repo/perf.data"]],
    ["perf record -e cycles -p 1234", ["/repo/perf.data"]],
    ["perf stat -o gen/stat.txt ./app", ["/repo/gen/stat.txt"]],
    ["perf stat ./app", []],
    ["perf report -i gen/perf.data", []],
    ["perf script -i gen/perf.data", []],
    ["perf top", []],
    ["perf data convert --to-ctf gen/ctf --to-json gen/trace.json", ["/repo/gen/ctf", "/repo/gen/trace.json"]],
    ["perf archive", ["/repo/perf.data.tar.bz2"]],
    ["trace-cmd record -o gen/trace.dat -e sched ./app", ["/repo/gen/trace.dat"]],
    ["trace-cmd record -e sched ./app", ["/repo/trace.dat"]],
    ["trace-cmd extract -o gen/trace.dat", ["/repo/gen/trace.dat"]],
    ["trace-cmd report -i gen/trace.dat", []],
    ["valgrind --log-file=gen/valgrind.log ./app", ["/repo/gen/valgrind.log"]],
    ["valgrind --tool=callgrind ./app", ["/repo/callgrind.out"]],
    ["valgrind --tool=callgrind --callgrind-out-file=gen/callgrind.out ./app", ["/repo/gen/callgrind.out"]],
    ["valgrind --tool=cachegrind ./app", ["/repo/cachegrind.out"]],
    ["valgrind --tool=massif --massif-out-file=gen/massif.out ./app", ["/repo/gen/massif.out"]],
    ["valgrind --tool=dhat ./app", ["/repo/dhat.out"]],
    ["valgrind --xml=yes --xml-file=gen/valgrind.xml ./app", ["/repo/gen/valgrind.xml"]],
    ["valgrind ./app", []],
    ["valgrind --leak-check=full ./app", []],
    ["asprof -d 30 -f gen/flame.html 1234", ["/repo/gen/flame.html"]],
    ["asprof start -e cpu -f gen/profile.jfr 1234", ["/repo/gen/profile.jfr"]],
    ["profiler.sh -d 30 -o collapsed -f gen/collapsed.txt 1234", ["/repo/gen/collapsed.txt"]],
    ["asprof status 1234", []],
    ["jmap -dump:live,format=b,file=gen/heap.hprof 1234", ["/repo/gen/heap.hprof"]],
    ["jmap -histo 1234", []],
    ["jcmd 1234 JFR.start duration=60s filename=gen/recording.jfr", ["/repo/gen/recording.jfr"]],
    ["jcmd 1234 JFR.dump filename=gen/recording.jfr", ["/repo/gen/recording.jfr"]],
    ["jcmd 1234 Thread.print", []],
    ["dotnet-trace collect -p 1234 -o gen/trace.nettrace", ["/repo/gen/trace.nettrace"]],
    ["dotnet-dump collect -p 1234 --output gen/core.dump", ["/repo/gen/core.dump"]],
    ["dotnet-gcdump collect -p 1234 -o gen/heap.gcdump", ["/repo/gen/heap.gcdump"]],
    ["dotnet-counters collect -p 1234 -o gen/counters.csv", ["/repo/gen/counters.csv"]],
    ["dotnet-counters monitor -p 1234", []],
    ["dotnet-dump analyze gen/core.dump", []],
    ["dotnet-trace convert --format speedscope gen/trace.nettrace", ["/repo/gen/trace.speedscope.json"]],
    ["dotnet-trace convert --format chromium -o gen/trace.json gen/trace.nettrace", ["/repo/gen/trace.json"]],
    ["xctrace record --template 'Time Profiler' --output gen/profile.trace --launch -- ./app", ["/repo/gen/profile.trace"]],
    ["xctrace export --input gen/profile.trace --output gen/export.xml", ["/repo/gen/export.xml"]],
    ["xctrace list devices", []],
    ["nsys profile -o gen/report ./app", ["/repo/gen/report.nsys-rep"]],
    ["nsys profile --output gen/report.nsys-rep ./app", ["/repo/gen/report.nsys-rep"]],
    ["nsys export --output gen/report.sqlite gen/report.nsys-rep", ["/repo/gen/report.sqlite"]],
    ["nsys stats gen/report.nsys-rep", []],
    ["ncu -o gen/report ./app", ["/repo/gen/report.ncu-rep"]],
    ["ncu --export gen/report.ncu-rep ./app", ["/repo/gen/report.ncu-rep"]],
    ["ncu --import gen/report.ncu-rep", []],
    ["vtune -collect hotspots -result-dir gen/vtune -- ./app", ["/repo/gen/vtune"]],
    ["amplxe-cl -report summary -result-dir gen/vtune -report-output gen/summary.txt", ["/repo/gen/vtune", "/repo/gen/summary.txt"]],
    ["vtune -report summary -result-dir gen/vtune", ["/repo/gen/vtune"]],
    ["rocprof -o gen/results.csv ./app", ["/repo/gen/results.csv"]],
    ["rocprofv3 --output-directory gen/rocprof -- ./app", ["/repo/gen/rocprof"]],
    ["tracy-capture -o gen/trace.tracy -a 127.0.0.1", ["/repo/gen/trace.tracy"]],
    ["simpleperf record -o gen/perf.data ./app", ["/repo/gen/perf.data"]],
    ["simpleperf record ./app", ["/repo/perf.data"]],
    ["simpleperf report -i gen/perf.data", []],
    ["perfetto -c config.pbtx -o gen/trace.perfetto-trace", ["/repo/gen/trace.perfetto-trace"]],
    ["systrace -o gen/trace.html sched gfx", ["/repo/gen/trace.html"]],
    ["samply record -o gen/profile.json.gz ./app", ["/repo/gen/profile.json.gz"]],
    ["samply record ./app", ["/repo/profile.json.gz"]],
    ["samply load gen/profile.json.gz", []],
    ["py-spy record -o gen/flame.svg -- python app.py", ["/repo/gen/flame.svg"]],
    ["py-spy record --pid 1234", ["/repo/flamegraph.svg"]],
    ["py-spy top --pid 1234", []],
    ["py-spy dump --pid 1234", []],
    ["austin -o gen/austin.txt -p 1234", ["/repo/gen/austin.txt"]],
    ["austin -p 1234", []],
    ["memray run -o gen/memray.bin app.py", ["/repo/gen/memray.bin"]],
    ["memray flamegraph -o gen/flame.html gen/memray.bin", ["/repo/gen/flame.html"]],
    ["memray summary gen/memray.bin", []],
    ["pyinstrument -o gen/profile.txt app.py", ["/repo/gen/profile.txt"]],
    ["pyinstrument app.py", []],
    ["scalene --outfile gen/profile.json app.py", ["/repo/gen/profile.json"]],
    ["python3 -m cProfile -o gen/stats.out app.py", ["/repo/gen/stats.out"]],
    ["python -m pyinstrument -o gen/profile.txt app.py", ["/repo/gen/profile.txt"]],
    ["cargo flamegraph --output gen/flame.svg -- ./app", ["/repo/gen/flame.svg"]],
    ["cargo flamegraph -- ./app", ["/repo/flamegraph.svg"]],
    ["cargo-flamegraph -o gen/flame.svg", ["/repo/gen/flame.svg"]],
    ["go tool pprof -output=gen/flame.svg cpu.prof", ["/repo/gen/flame.svg"]],
    ["pprof -output gen/profile.txt cpu.prof", ["/repo/gen/profile.txt"]],
    ["go tool pprof -top cpu.prof", []],
    ["pprof -http=:8080 cpu.prof", []],
    ["tcpdump -i eth0 -w gen/capture.pcap", ["/repo/gen/capture.pcap"]],
    ["tcpdump -i eth0 -C 10 -W 5 -w gen/capture.pcap", ["/repo/gen/capture.pcap"]],
    ["tcpdump -r gen/capture.pcap", []],
    ["tcpdump -i eth0 port 443", []],
    ["tshark -i eth0 -w gen/capture.pcapng", ["/repo/gen/capture.pcapng"]],
    ["tshark -r gen/capture.pcapng -Y http", []],
    ["dumpcap -i eth0 -w gen/capture.pcapng", ["/repo/gen/capture.pcapng"]],
    ["dumpcap -D", []],
    ["wireshark -k -i eth0 -w gen/capture.pcapng", ["/repo/gen/capture.pcapng"]],
    ["ngrep -d eth0 -O gen/capture.pcap 'GET '", ["/repo/gen/capture.pcap"]],
    ["ngrep -I gen/capture.pcap 'GET '", []],
    ["tcpflow -i eth0 -o gen/flows", ["/repo/gen/flows"]],
    ["tcpflow -r gen/capture.pcap", ["/repo"]],
    ["tcpflow -c -i eth0", []],
    ["mitmdump -w gen/flows.mitm", ["/repo/gen/flows.mitm"]],
    ["mitmproxy --save-stream-file gen/flows.mitm", ["/repo/gen/flows.mitm"]],
    ["mitmdump -r gen/flows.mitm", []],
    ["lttng create session --output=gen/lttng", ["/repo/gen/lttng"]],
    ["lttng start session", []],
    ["hyperfine --export-json gen/bench.json ./app", ["/repo/gen/bench.json"]],
    ["hyperfine --export-markdown gen/bench.md --export-csv gen/bench.csv ./app", ["/repo/gen/bench.md", "/repo/gen/bench.csv"]],
    ["hyperfine --warmup 3 --runs 10 ./app", []],
    ["hyperfine --output gen/command.out ./app", ["/repo/gen/command.out"]],
    ["hyperfine --output null ./app", []],
    ["k6 run --summary-export gen/summary.json script.js", ["/repo/gen/summary.json"]],
    ["k6 run -o json=gen/results.json script.js", ["/repo/gen/results.json"]],
    ["k6 run --out csv=gen/results.csv --console-output gen/console.log script.js", ["/repo/gen/console.log", "/repo/gen/results.csv"]],
    ["k6 run -o influxdb=http://localhost:8086/k6 script.js", []],
    ["k6 run script.js", []],
    ["k6 archive -O gen/archive.tar script.js", ["/repo/gen/archive.tar"]],
    ["k6 inspect script.js", []],
    ["locust -f locustfile.py --headless -u 10 -r 2 -t 1m --csv gen/run", ["/repo/gen/run"]],
    ["locust -f locustfile.py --headless --html gen/report.html --logfile gen/locust.log", ["/repo/gen/report.html", "/repo/gen/locust.log"]],
    ["locust -f locustfile.py", []],
    ["vegeta attack -targets targets.txt -output gen/results.bin", ["/repo/gen/results.bin"]],
    ["vegeta report -output gen/report.txt gen/results.bin", ["/repo/gen/report.txt"]],
    ["vegeta encode -to json -output gen/results.json gen/results.bin", ["/repo/gen/results.json"]],
    ["vegeta plot gen/results.bin", []],
    ["artillery run -o gen/report.json load.yml", ["/repo/gen/report.json"]],
    ["artillery run load.yml", []],
    ["lighthouse https://example.com --output json --output-path gen/lighthouse.json", ["/repo/gen/lighthouse.json"]],
    ["lighthouse https://example.com --output json --output-path stdout", []],
    ["jmeter -n -t plan.jmx -l gen/results.jtl -e -o gen/dashboard", ["/repo/gen/results.jtl", "/repo/gen/dashboard"]],
    ["jmeter -n -t plan.jmx -j gen/jmeter.log", ["/repo/gen/jmeter.log"]],
    ["jmeter -t plan.jmx", []],
    ["gatling -s com.example.Simulation -rf gen/results", ["/repo/gen/results"]],
    ["gatling --results-folder gen/results -s com.example.Simulation", ["/repo/gen/results"]],
    ["sitespeed.io --outputFolder gen/sitespeed https://example.com", ["/repo/gen/sitespeed"]],
    ["sitespeed.io https://example.com", ["/repo/sitespeed-result"]],
    ["ab -n 1000 -c 10 -g gen/gnuplot.tsv -e gen/results.csv https://example.com/", ["/repo/gen/gnuplot.tsv", "/repo/gen/results.csv"]],
    ["ab -n 1000 -c 10 https://example.com/", []],
    ["pnpm exec hyperfine --export-json gen/bench.json ./app", ["/repo/gen/bench.json"]],
    ["uv run py-spy record -o gen/flame.svg -- python app.py", ["/repo/gen/flame.svg"]],
    ["npx lighthouse https://example.com --output-path gen/lighthouse.json", ["/repo/gen/lighthouse.json"]],
    ["sudo tcpdump -i eth0 -w gen/capture.pcap", ["/repo/gen/capture.pcap"]],
    ["pnpm run bench", []],
    ["hyperfine --export-json $DEST ./app", []],
    ["pprof -top -output=gen/flame.svg cpu.prof", ["/repo/gen/flame.svg"]],
    ["pprof -text -output gen/profile.txt cpu.prof", ["/repo/gen/profile.txt"]],
    ["vegeta attack -insecure -output gen/results.bin", ["/repo/gen/results.bin"]],
    ["vegeta attack -keepalive -http2 -output gen/results.bin", ["/repo/gen/results.bin"]],
    ["vtune -quiet -result-dir gen/vtune -- ./app", ["/repo/gen/vtune"]],
    ["vtune -verbose -report-output gen/summary.txt -result-dir gen/vtune", ["/repo/gen/vtune", "/repo/gen/summary.txt"]],
    ["hyperfine --show-all --export-json gen/bench.json ./app", ["/repo/gen/bench.json"]],
    ["artillery run -q --insecure --output gen/report.json test.yml", ["/repo/gen/report.json"]],
    ["strace -o $DEST ./app", []],
    ["perf record --help", []],
    ["k6 version", []],
    ["cd gen && strace -o trace.log ../app", ["/repo/gen/trace.log"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
