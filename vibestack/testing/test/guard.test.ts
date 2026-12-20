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

describe("shellWrites test runners", () => {
  it("counts the report, coverage and snapshot files a test runner writes", () => {
    const cases: [string, string[]][] = [
      ["jest --coverageDirectory=gen/cov", ["/repo/gen/cov"]],
      ["jest --coverage --coverageDirectory gen/cov src/foo.test.ts", ["/repo/gen/cov"]],
      ["jest --coverage", ["/repo/coverage"]],
      ["jest --json --outputFile=gen/results.json", ["/repo/gen/results.json"]],
      ["jest -u src/foo.test.ts", ["/repo/src/__snapshots__/foo.test.ts.snap"]],
      ["jest --updateSnapshot src/bar.spec.tsx", ["/repo/src/__snapshots__/bar.spec.tsx.snap"]],
      ["jest src/foo.test.ts", []],
      ["jest --listTests", []],
      ["jest --json", []],
      ["vitest run --coverage.reportsDirectory=gen/cov", ["/repo/gen/cov"]],
      ["vitest run --coverage", ["/repo/coverage"]],
      ["vitest run --reporter=junit --outputFile=gen/junit.xml", ["/repo/gen/junit.xml"]],
      ["vitest run --outputFile.junit=gen/junit.xml", ["/repo/gen/junit.xml"]],
      ["vitest run -u src/foo.test.ts", ["/repo/src/__snapshots__/foo.test.ts.snap"]],
      ["vitest run src/foo.test.ts", []],
      ["mocha --reporter json --reporter-options output=gen/results.json", ["/repo/gen/results.json"]],
      ["mocha --reporter spec test/foo.js", []],
      ["ava --update-snapshots test/foo.js", ["/repo/test/snapshots"]],
      ["ava test/foo.js", []],
      ["c8 --reports-dir=gen/cov node test.js", ["/repo/gen/cov"]],
      ["c8 node test.js", ["/repo/coverage"]],
      ["nyc mocha", ["/repo/.nyc_output", "/repo/coverage"]],
      ["nyc --report-dir=gen/cov --temp-dir=gen/tmp mocha", ["/repo/gen/cov", "/repo/gen/tmp"]],
      ["istanbul cover --dir gen/cov test.js", ["/repo/gen/cov"]],
      ["cypress run --config screenshotsFolder=gen/shots,videosFolder=gen/videos", ["/repo/gen/shots", "/repo/gen/videos"]],
      ["cypress run --reporter junit --reporter-options mochaFile=gen/results.xml", ["/repo/gen/results.xml"]],
      ["cypress open", []],
      ["playwright test --output=gen/results", ["/repo/gen/results"]],
      ["playwright test", ["/repo/test-results"]],
      ["playwright test --update-snapshots e2e/foo.spec.ts", ["/repo/test-results", "/repo/e2e/foo.spec.ts-snapshots"]],
      ["playwright test --list", []],
      ["bun test --coverage-dir=gen/cov", ["/repo/gen/cov"]],
      ["bun test --coverage", ["/repo/coverage"]],
      ["bun test --reporter=junit --reporter-outfile=gen/junit.xml", ["/repo/gen/junit.xml"]],
      ["bun test", []],
      ["node --test --test-reporter=junit --test-reporter-destination=gen/junit.xml", ["/repo/gen/junit.xml"]],
      ["node --test test/foo.js", []],
      ["node script.js --test-reporter-destination=gen/junit.xml", []],
      ["pnpm exec jest --coverageDirectory=gen/cov", ["/repo/gen/cov"]],
      ["pytest --junitxml=gen/results.xml", ["/repo/gen/results.xml"]],
      ["pytest -k gen --junit-xml gen/results.xml tests/", ["/repo/gen/results.xml"]],
      ["pytest --html=gen/report.html --self-contained-html", ["/repo/gen/report.html"]],
      ["pytest --cov=src --cov-report=xml:gen/coverage.xml", ["/repo/.coverage", "/repo/gen/coverage.xml"]],
      ["pytest --cov --cov-report=html", ["/repo/.coverage", "/repo/htmlcov"]],
      ["pytest --cov-report=term-missing", []],
      ["pytest --json-report-file=gen/report.json", ["/repo/gen/report.json"]],
      ["pytest --basetemp=gen/tmp tests/", ["/repo/gen/tmp"]],
      ["pytest --snapshot-update tests/test_foo.py", ["/repo/tests/__snapshots__"]],
      ["pytest tests/", []],
      ["pytest --collect-only", []],
      ["python -m pytest --junitxml=gen/results.xml", ["/repo/gen/results.xml"]],
      ["uv run pytest --junitxml=gen/results.xml", ["/repo/gen/results.xml"]],
      ["coverage html -d gen/htmlcov", ["/repo/gen/htmlcov"]],
      ["coverage html", ["/repo/htmlcov"]],
      ["coverage xml -o gen/coverage.xml", ["/repo/gen/coverage.xml"]],
      ["coverage xml", ["/repo/coverage.xml"]],
      ["coverage json", ["/repo/coverage.json"]],
      ["coverage run --data-file=gen/.coverage -m pytest", ["/repo/gen/.coverage"]],
      ["coverage run -m pytest", ["/repo/.coverage"]],
      ["coverage report", []],
      ["behave --junit --junit-directory=gen/reports", ["/repo/gen/reports"]],
      ["behave --junit", ["/repo/reports"]],
      ["behave -f json -o gen/results.json", ["/repo/gen/results.json"]],
      ["behave features/", []],
      ["robot -d gen/results tests/", ["/repo/gen/results/output.xml", "/repo/gen/results/log.html", "/repo/gen/results/report.html"]],
      ["robot --output gen/out.xml --log NONE --report NONE tests/", ["/repo/gen/out.xml"]],
      ["robot --xunit gen/xunit.xml tests/", ["/repo/output.xml", "/repo/log.html", "/repo/report.html", "/repo/gen/xunit.xml"]],
      ["robot --dryrun tests/", []],
      ["go test -coverprofile=gen/cover.out ./...", ["/repo/gen/cover.out"]],
      ["go test -cpuprofile gen/cpu.prof -memprofile=gen/mem.prof ./...", ["/repo/gen/cpu.prof", "/repo/gen/mem.prof"]],
      ["go test -o gen/testbin ./pkg", ["/repo/gen/testbin"]],
      ["go test ./...", []],
      ["go test -list TestFoo ./...", []],
      ["go tool cover -html=cover.out -o gen/coverage.html", ["/repo/gen/coverage.html"]],
      ["cargo tarpaulin --out Xml --output-dir gen/cov", ["/repo/gen/cov/cobertura.xml"]],
      ["cargo tarpaulin --out Html", ["/repo/tarpaulin-report.html"]],
      ["cargo llvm-cov --lcov --output-path gen/lcov.info", ["/repo/gen/lcov.info"]],
      ["cargo llvm-cov --html --output-dir gen/html", ["/repo/gen/html"]],
      ["cargo test", []],
      ["dotnet test --results-directory gen/results --logger trx", ["/repo/gen/results"]],
      ["dotnet test --logger 'trx;LogFileName=gen/results.trx'", ["/repo/gen/results.trx"]],
      ["dotnet test --collect:'XPlat Code Coverage'", ["/repo/TestResults"]],
      ["dotnet test", []],
      ["vstest.console tests.dll --ResultsDirectory:gen/results", ["/repo/gen/results"]],
      ["phpunit --log-junit gen/junit.xml", ["/repo/gen/junit.xml"]],
      ["phpunit --coverage-html gen/cov --coverage-clover gen/clover.xml", ["/repo/gen/cov", "/repo/gen/clover.xml"]],
      ["phpunit --coverage-text=gen/coverage.txt", ["/repo/gen/coverage.txt"]],
      ["phpunit --coverage-text tests/", []],
      ["phpunit --list-tests", []],
      ["pest --log-junit=gen/junit.xml", ["/repo/gen/junit.xml"]],
      ["rspec --format html --out gen/report.html", ["/repo/gen/report.html"]],
      ["rspec -f json -o gen/results.json spec/", ["/repo/gen/results.json"]],
      ["rspec spec/", []],
      ["rspec --dry-run spec/", []],
      ["bundle exec rspec --out gen/report.txt", ["/repo/gen/report.txt"]],
      ["swift test --xunit-output gen/junit.xml", ["/repo/gen/junit.xml"]],
      ["swift test --enable-code-coverage", ["/repo/.build/debug/codecov"]],
      ["swift test", []],
      ["xcodebuild test -scheme App -resultBundlePath gen/Test.xcresult -derivedDataPath gen/Derived", ["/repo/gen/Test.xcresult", "/repo/gen/Derived"]],
      ["xcodebuild -list", []],
      ["flutter test --coverage", ["/repo/coverage/lcov.info"]],
      ["flutter test", []],
      ["dart test --coverage=gen/cov", ["/repo/gen/cov"]],
      ["dart test --file-reporter json:gen/results.json", ["/repo/gen/results.json"]],
      ["dart test", []],
      ["mix test --cover", ["/repo/cover"]],
      ["mix test", []],
      ["ctest --output-junit gen/junit.xml --output-log gen/ctest.log", ["/repo/gen/junit.xml", "/repo/gen/ctest.log"]],
      ["ctest --show-only", []],
      ["./build/foo_test --gtest_output=xml:gen/junit.xml", ["/repo/gen/junit.xml"]],
      ["./build/foo_test --gtest_filter=Foo.*", []],
      ["tox -e py312", ["/repo/.tox"]],
      ["tox --workdir gen/tox -e py312", ["/repo/gen/tox"]],
      ["tox --listenvs", []],
      ["nox -s tests", ["/repo/.nox"]],
      ["nox --envdir gen/nox -s tests", ["/repo/gen/nox"]],
      ["gradle test", ["/repo/build/test-results", "/repo/build/reports/tests"]],
      ["./gradlew :app:test", ["/repo/build/test-results", "/repo/build/reports/tests"]],
      ["gradle test --dry-run", []],
      ["gradle build", []],
      ["mvn test", ["/repo/target/surefire-reports"]],
      ["mvn verify -DskipTests", []],
      ["mvn compile", []],
      ["deno test --coverage=gen/cov", ["/repo/gen/cov"]],
      ["deno test --junit-path=gen/junit.xml", ["/repo/gen/junit.xml"]],
      ["deno test", []],
      ["cd gen && pytest --junitxml=results.xml", ["/repo/gen/results.xml"]],
      ["sudo jest --coverageDirectory=gen/cov", ["/repo/gen/cov"]],
      ["jest --help", []],
      ["pytest --version", []],
      ["echo x > gen/f", ["/repo/gen/f"]],
      ["echo x | tee gen/f", ["/repo/gen/f"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
