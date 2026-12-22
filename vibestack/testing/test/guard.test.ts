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

describe("shellWrites fuzzing and mutation tools — spec/contributor/workflow.md, \"Story: Ship useful work through the project's repository\"", () => {
  it("counts the file a fuzzing or mutation tool writes, and nothing for list, show, dump, replay, help, version or neighbouring-family runs", () => {
    expect(shellWrites("afl-cmin -i gen/seeds -o gen/minimized -- ./target @@", "/repo")).toEqual(["/repo/gen/minimized"]);
    expect(shellWrites("afl-cmin -i gen/seeds -o gen/minimized --crash-dir gen/crashes -- ./target @@", "/repo")).toEqual(["/repo/gen/minimized","/repo/gen/crashes"]);
    expect(shellWrites("afl-cmin -i gen/seeds -- ./target @@", "/repo")).toEqual([]);
    expect(shellWrites("afl-tmin -i gen/crash -o gen/minimized -- ./target @@", "/repo")).toEqual(["/repo/gen/minimized"]);
    expect(shellWrites("afl-tmin -i gen/crash -o gen/minimized -t 1000 -m 256 -- ./target", "/repo")).toEqual(["/repo/gen/minimized"]);
    expect(shellWrites("afl-tmin -i gen/crash -- ./target @@", "/repo")).toEqual([]);
    expect(shellWrites("afl-plot gen/out/default gen/plots", "/repo")).toEqual(["/repo/gen/plots"]);
    expect(shellWrites("afl-plot gen/out/one gen/out/two gen/plots", "/repo")).toEqual(["/repo/gen/plots"]);
    expect(shellWrites("afl-plot gen/out/default", "/repo")).toEqual([]);
    expect(shellWrites("jazzer --cp=gen/fuzz.jar --target_class=com.example.Fuzz gen/corpus", "/repo")).toEqual(["/repo/gen/corpus"]);
    expect(shellWrites("jazzer --cp=gen/fuzz.jar --target_class=com.example.Fuzz --coverage_report=gen/coverage.html gen/corpus", "/repo")).toEqual(["/repo/gen/coverage.html","/repo/gen/corpus"]);
    expect(shellWrites("jazzer --cp=gen/fuzz.jar --reproducer_path=gen/reproducers", "/repo")).toEqual(["/repo/gen/reproducers"]);
    expect(shellWrites("jazzer --cp=gen/fuzz.jar -artifact_prefix=gen/artifacts/ gen/corpus", "/repo")).toEqual(["/repo/gen/artifacts","/repo/gen/corpus"]);
    expect(shellWrites("jazzer --cp=gen/fuzz.jar -exact_artifact_path=gen/crash-input gen/corpus", "/repo")).toEqual(["/repo/gen/crash-input","/repo/gen/corpus"]);
    expect(shellWrites("jazzer --cp=gen/fuzz.jar --target_class=com.example.Fuzz", "/repo")).toEqual([]);
    expect(shellWrites("cargo fuzz init", "/repo")).toEqual(["/repo/fuzz"]);
    expect(shellWrites("cargo fuzz add parse_frame", "/repo")).toEqual(["/repo/fuzz"]);
    expect(shellWrites("cargo fuzz run parse_frame", "/repo")).toEqual(["/repo/fuzz"]);
    expect(shellWrites("cargo fuzz run parse_frame -- -max_total_time=60", "/repo")).toEqual(["/repo/fuzz"]);
    expect(shellWrites("cargo fuzz cmin parse_frame", "/repo")).toEqual(["/repo/fuzz"]);
    expect(shellWrites("cargo fuzz tmin parse_frame gen/crash", "/repo")).toEqual(["/repo/fuzz"]);
    expect(shellWrites("cargo fuzz coverage parse_frame", "/repo")).toEqual(["/repo/fuzz"]);
    expect(shellWrites("cargo fuzz list", "/repo")).toEqual([]);
    expect(shellWrites("cargo fuzz fmt parse_frame gen/crash", "/repo")).toEqual([]);
    expect(shellWrites("cargo fuzz check", "/repo")).toEqual([]);
    expect(shellWrites("cargo build", "/repo")).toEqual([]);
    expect(shellWrites("cargo test", "/repo")).toEqual([]);
    expect(shellWrites("cargo mutants", "/repo")).toEqual(["/repo/mutants.out"]);
    expect(shellWrites("cargo mutants --output gen/mutation", "/repo")).toEqual(["/repo/gen/mutation"]);
    expect(shellWrites("cargo mutants --dir gen/crate --output gen/mutation", "/repo")).toEqual(["/repo/gen/mutation"]);
    expect(shellWrites("cargo-mutants --output gen/mutation", "/repo")).toEqual(["/repo/gen/mutation"]);
    expect(shellWrites("cargo mutants --list", "/repo")).toEqual([]);
    expect(shellWrites("cargo fuzzcheck tests::fuzz_parse", "/repo")).toEqual(["/repo/fuzz"]);
    expect(shellWrites("cargo fuzzcheck --test integration tests::fuzz_parse --max-cplx 1024", "/repo")).toEqual(["/repo/fuzz"]);
    expect(shellWrites("cargo fuzzcheck tests::fuzz_parse --command read --input-file gen/crash.json", "/repo")).toEqual([]);
    expect(shellWrites("radamsa -o gen/fuzzed.bin gen/seed.bin", "/repo")).toEqual(["/repo/gen/fuzzed.bin"]);
    expect(shellWrites("radamsa --output gen/test-%n.foo -n 100 gen/seed.foo", "/repo")).toEqual(["/repo/gen/test-%n.foo"]);
    expect(shellWrites("radamsa -o gen/fuzzed.bin -M gen/meta.txt gen/seed.bin", "/repo")).toEqual(["/repo/gen/fuzzed.bin","/repo/gen/meta.txt"]);
    expect(shellWrites("radamsa --meta gen/meta.txt gen/seed.bin", "/repo")).toEqual(["/repo/gen/meta.txt"]);
    expect(shellWrites("radamsa gen/seed.bin", "/repo")).toEqual([]);
    expect(shellWrites("radamsa -o :8080 -n 10 gen/seed.bin", "/repo")).toEqual([]);
    expect(shellWrites("radamsa -o 127.0.0.1:8080 -n 10 gen/seed.bin", "/repo")).toEqual([]);
    expect(shellWrites("echidna gen/Token.sol --contract TokenTest --corpus-dir gen/corpus", "/repo")).toEqual(["/repo/gen/corpus"]);
    expect(shellWrites("echidna gen/Token.sol --coverage-dir gen/coverage", "/repo")).toEqual(["/repo/gen/coverage"]);
    expect(shellWrites("echidna gen/Token.sol --contract TokenTest --config echidna.yaml", "/repo")).toEqual([]);
    expect(shellWrites("echidna gen/Token.sol --format json", "/repo")).toEqual([]);
    expect(shellWrites("halmos --contract TokenTest --json-output gen/halmos.json", "/repo")).toEqual(["/repo/gen/halmos.json"]);
    expect(shellWrites("halmos --function check_transfer --loop 5", "/repo")).toEqual([]);
    expect(shellWrites("halmos --statistics", "/repo")).toEqual([]);
    expect(shellWrites("mutmut run", "/repo")).toEqual(["/repo/mutants"]);
    expect(shellWrites("mutmut run --paths-to-mutate gen/module.py", "/repo")).toEqual(["/repo/mutants"]);
    expect(shellWrites("mutmut results", "/repo")).toEqual([]);
    expect(shellWrites("mutmut show 3", "/repo")).toEqual([]);
    expect(shellWrites("mutmut browse", "/repo")).toEqual([]);
    expect(shellWrites("cosmic-ray new-config gen/config.toml", "/repo")).toEqual(["/repo/gen/config.toml"]);
    expect(shellWrites("cosmic-ray init gen/config.toml gen/session.sqlite", "/repo")).toEqual(["/repo/gen/session.sqlite"]);
    expect(shellWrites("cosmic-ray exec gen/config.toml gen/session.sqlite", "/repo")).toEqual(["/repo/gen/session.sqlite"]);
    expect(shellWrites("cosmic-ray baseline --session-file gen/session.sqlite gen/config.toml", "/repo")).toEqual(["/repo/gen/session.sqlite"]);
    expect(shellWrites("cosmic-ray baseline gen/config.toml", "/repo")).toEqual([]);
    expect(shellWrites("cosmic-ray dump gen/session.sqlite", "/repo")).toEqual([]);
    expect(shellWrites("cosmic-ray distributors", "/repo")).toEqual([]);
    expect(shellWrites("restler compile --api_spec gen/openapi.json", "/repo")).toEqual(["/repo/Compile"]);
    expect(shellWrites("restler test --grammar_file Compile/grammar.py --dictionary_file Compile/dict.json", "/repo")).toEqual(["/repo/Test"]);
    expect(shellWrites("restler fuzz-lean --grammar_file Compile/grammar.py --dictionary_file Compile/dict.json --target_ip api.example.com --target_port 443", "/repo")).toEqual(["/repo/FuzzLean"]);
    expect(shellWrites("restler fuzz --grammar_file Compile/grammar.py --dictionary_file Compile/dict.json --time_budget 1", "/repo")).toEqual(["/repo/Fuzz"]);
    expect(shellWrites("restler compile --api_spec gen/openapi.json --workingDirPath gen/restler", "/repo")).toEqual(["/repo/gen/restler"]);
    expect(shellWrites("Restler compile --api_spec gen/openapi.json", "/repo")).toEqual(["/repo/Compile"]);
    expect(shellWrites("restler generate_config --specs gen/openapi.json --output_dir gen/restler-config", "/repo")).toEqual(["/repo/gen/restler-config"]);
    expect(shellWrites("restler replay --replay_log gen/bug.replay.txt", "/repo")).toEqual([]);
    expect(shellWrites("evomaster --blackBox true --problemType REST --schema gen/openapi.json", "/repo")).toEqual(["/repo/generated_tests"]);
    expect(shellWrites("evomaster --problemType REST --schema gen/openapi.json --outputFolder gen/generated", "/repo")).toEqual(["/repo/gen/generated"]);
    expect(shellWrites("evomaster --outputFolder gen/generated --outputFormat PYTHON_UNITTEST --maxTime 60s", "/repo")).toEqual(["/repo/gen/generated"]);
    expect(shellWrites("go-fuzz -bin=./gen/png-fuzz.zip -workdir=gen/work", "/repo")).toEqual(["/repo/gen/work"]);
    expect(shellWrites("go-fuzz -bin=./gen/png-fuzz.zip", "/repo")).toEqual(["/repo/corpus","/repo/crashers"]);
    expect(shellWrites("go-fuzz -bin=./gen/png-fuzz.zip -coverprofile=gen/cover.out", "/repo")).toEqual(["/repo/gen/cover.out","/repo/corpus","/repo/crashers"]);
    expect(shellWrites("go-fuzz-build example.com/png", "/repo")).toEqual(["/repo/png-fuzz.zip"]);
    expect(shellWrites("go-fuzz-build -o gen/png-fuzz.zip example.com/png", "/repo")).toEqual(["/repo/gen/png-fuzz.zip"]);
    expect(shellWrites("go-fuzz-build -func FuzzParse -o gen/parse-fuzz.zip example.com/parser", "/repo")).toEqual(["/repo/gen/parse-fuzz.zip"]);
    expect(shellWrites("go-fuzz-build", "/repo")).toEqual([]);
    expect(shellWrites("FuzzilliCli --profile=v8 --storagePath=gen/storage gen/d8", "/repo")).toEqual(["/repo/gen/storage"]);
    expect(shellWrites("FuzzilliCli --profile=jerryscript --jobs=2 --storagePath gen/storage gen/jerry", "/repo")).toEqual(["/repo/gen/storage"]);
    expect(shellWrites("FuzzilliCli --profile=v8 gen/d8", "/repo")).toEqual([]);
    expect(shellWrites("gremlins unleash --output gen/report.json", "/repo")).toEqual(["/repo/gen/report.json"]);
    expect(shellWrites("gremlins unleash -o gen/report.json ./...", "/repo")).toEqual(["/repo/gen/report.json"]);
    expect(shellWrites("gremlins run --output=gen/report.json --ci-output gen/ci.txt", "/repo")).toEqual(["/repo/gen/report.json","/repo/gen/ci.txt"]);
    expect(shellWrites("gremlins unleash", "/repo")).toEqual([]);
    expect(shellWrites("gremlins unleash --output -", "/repo")).toEqual([]);
    expect(shellWrites("gremlins unleash --dry-run", "/repo")).toEqual([]);
    expect(shellWrites("timeout 60 afl-tmin -i gen/crash -o gen/minimized -- ./target @@", "/repo")).toEqual(["/repo/gen/minimized"]);
    expect(shellWrites("sudo radamsa -o gen/fuzzed.bin gen/seed.bin", "/repo")).toEqual(["/repo/gen/fuzzed.bin"]);
    expect(shellWrites("uv run mutmut run", "/repo")).toEqual(["/repo/mutants"]);
    expect(shellWrites("uv run cosmic-ray init gen/config.toml gen/session.sqlite", "/repo")).toEqual(["/repo/gen/session.sqlite"]);
    expect(shellWrites("afl-tmin -i gen/crash -o gen/minimized -- ./target @@ > gen/log.txt", "/repo")).toEqual(["/repo/gen/log.txt","/repo/gen/minimized"]);
    expect(shellWrites("gremlins unleash -o gen/report.json | tee gen/log.txt", "/repo")).toEqual(["/repo/gen/report.json","/repo/gen/log.txt"]);
    expect(shellWrites("afl-cmin -i gen/seeds -o gen/minimized -- ./target @@ && afl-plot gen/out/default gen/plots", "/repo")).toEqual(["/repo/gen/minimized","/repo/gen/plots"]);
    expect(shellWrites("afl-fuzz -i gen/seeds -o gen/out -- ./target @@", "/repo")).toEqual([]);
    expect(shellWrites("honggfuzz -i gen/seeds -W gen/hongg -- ./target", "/repo")).toEqual([]);
    expect(shellWrites("afl-showmap -o gen/showmap.txt -- ./target", "/repo")).toEqual([]);
    expect(shellWrites("afl-analyze -i gen/crash -- ./target @@", "/repo")).toEqual([]);
    expect(shellWrites("afl-whatsup gen/out", "/repo")).toEqual([]);
    expect(shellWrites("afl-gotcpu", "/repo")).toEqual([]);
    expect(shellWrites("zzuf -s 42 -r 0.01 cat gen/input", "/repo")).toEqual([]);
    expect(shellWrites("schemathesis run gen/openapi.yaml --url https://api.example.com", "/repo")).toEqual([]);
    expect(shellWrites("stryker run", "/repo")).toEqual([]);
    expect(shellWrites("ffuf -u https://example.com/FUZZ -w gen/words.txt", "/repo")).toEqual([]);
    expect(shellWrites("wfuzz -w gen/words.txt https://example.com/FUZZ", "/repo")).toEqual([]);
    expect(shellWrites("syz-manager -config gen/syz.cfg", "/repo")).toEqual([]);
    expect(shellWrites("boo open gen/session.db", "/repo")).toEqual([]);
    expect(shellWrites("npm install", "/repo")).toEqual([]);
    expect(shellWrites("gcc -o gen/app gen/main.c", "/repo")).toEqual([]);
    expect(shellWrites("pandoc -o gen/out.pdf gen/in.md", "/repo")).toEqual([]);
    expect(shellWrites("marimo export html notebook.py -o gen/notebook.html", "/repo")).toEqual([]);
    expect(shellWrites("afl-tmin -i gen/crash -o $OUT -- ./target @@", "/repo")).toEqual([]);
    expect(shellWrites("gremlins unleash -o gen/*.json", "/repo")).toEqual([]);
    expect(shellWrites("echidna gen/Token.sol --corpus-dir $CORPUS", "/repo")).toEqual([]);
  });
});
