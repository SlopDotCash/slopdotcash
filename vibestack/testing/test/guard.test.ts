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

describe("shellWrites analysis tools", () => {
  it("counts the report file a linter, static analyser or security scanner writes", () => {
    const cases: [string, string[]][] = [
    ["echo x > gen/f", ["/repo/gen/f"]],
    ["echo x | tee gen/f", ["/repo/gen/f"]],
    ["echo x 2>&1", []],
    ["eslint --format json --output-file gen/eslint.json src", ["/repo/gen/eslint.json"]],
    ["eslint -f json -o gen/eslint.json src", ["/repo/gen/eslint.json"]],
    ["eslint --output-file=gen/eslint.json src", ["/repo/gen/eslint.json"]],
    ["eslint --fix src", []],
    ["eslint --format json src", []],
    ["eslint --version", []],
    ["pnpm exec eslint --output-file gen/eslint.json src", ["/repo/gen/eslint.json"]],
    ["npx --yes eslint --output-file gen/eslint.json src", ["/repo/gen/eslint.json"]],
    ["pnpm run lint --output-file gen/eslint.json", []],
    ["stylelint --formatter json --output-file gen/stylelint.json 'src/**/*.css'", ["/repo/gen/stylelint.json"]],
    ["stylelint --fix 'src/**/*.css'", []],
    ["biome lint --reporter=json --reporter-file=gen/biome.json src", ["/repo/gen/biome.json"]],
    ["biome ci --reporter-file gen/biome.json src", ["/repo/gen/biome.json"]],
    ["biome check --write src", []],
    ["tslint -c tslint.json -f json -o gen/tslint.json 'src/*.ts'", ["/repo/gen/tslint.json"]],
    ["madge --image gen/graph.svg src/index.ts", ["/repo/gen/graph.svg"]],
    ["madge --json src/index.ts", []],
    ["depcruise --output-type dot --output-to gen/graph.dot src", ["/repo/gen/graph.dot"]],
    ["dependency-cruiser -T json --output-to gen/deps.json src", ["/repo/gen/deps.json"]],
    ["jscpd src --reporters json,html --output gen/jscpd", ["/repo/gen/jscpd"]],
    ["markdownlint --output gen/markdownlint.txt '**/*.md'", ["/repo/gen/markdownlint.txt"]],
    ["markdownlint --fix '**/*.md'", []],
    ["spectral lint openapi.yaml --format sarif --output gen/spectral.sarif", ["/repo/gen/spectral.sarif"]],
    ["retire --outputformat json --outputpath gen/retire.json", ["/repo/gen/retire.json"]],
    ["njsscan --sarif --output gen/njsscan.sarif src", ["/repo/gen/njsscan.sarif"]],
    ["license-checker --json --out gen/licenses.json", ["/repo/gen/licenses.json"]],
    ["ruff check --output-format json --output-file gen/ruff.json src", ["/repo/gen/ruff.json"]],
    ["ruff check src", []],
    ["uv run ruff check --output-file gen/ruff.json src", ["/repo/gen/ruff.json"]],
    ["flake8 --format=json --output-file=gen/flake8.txt src", ["/repo/gen/flake8.txt"]],
    ["mypy --junit-xml gen/mypy.xml src", ["/repo/gen/mypy.xml"]],
    ["mypy --html-report gen/mypy-html src", ["/repo/gen/mypy-html"]],
    ["mypy --txt-report gen/mypy-txt --cobertura-xml-report gen/mypy-cobertura src", ["/repo/gen/mypy-cobertura", "/repo/gen/mypy-txt"]],
    ["python -m mypy --junit-xml gen/mypy.xml src", ["/repo/gen/mypy.xml"]],
    ["bandit -r src -f json -o gen/bandit.json", ["/repo/gen/bandit.json"]],
    ["bandit -r src -f json", []],
    ["python3 -m bandit -r src -o gen/bandit.json", ["/repo/gen/bandit.json"]],
    ["semgrep --config auto --sarif-output gen/semgrep.sarif src", ["/repo/gen/semgrep.sarif"]],
    ["semgrep --config p/ci --json --output gen/semgrep.json src", ["/repo/gen/semgrep.json"]],
    ["semgrep ci --sarif --output gen/semgrep.sarif", ["/repo/gen/semgrep.sarif"]],
    ["semgrep --config auto src", []],
    ["pip-audit --format json --output gen/pip-audit.json", ["/repo/gen/pip-audit.json"]],
    ["pip-audit --desc", []],
    ["pip-licenses --format=json --output-file=gen/licenses.json", ["/repo/gen/licenses.json"]],
    ["pytype src -o gen/pytype", ["/repo/gen/pytype"]],
    ["prospector --output-format json:gen/prospector.json src", ["/repo/gen/prospector.json"]],
    ["prospector --output-format json src", []],
    ["detect-secrets scan --baseline .secrets.baseline", ["/repo/.secrets.baseline"]],
    ["detect-secrets audit .secrets.baseline", []],
    ["gosec -fmt=sarif -out=gen/gosec.sarif ./...", ["/repo/gen/gosec.sarif"]],
    ["gosec -fmt=json ./...", []],
    ["go run github.com/securego/gosec/v2/cmd/gosec@latest -out=gen/gosec.json ./...", ["/repo/gen/gosec.json"]],
    ["golangci-lint run --output.sarif.path=gen/golangci.sarif ./...", ["/repo/gen/golangci.sarif"]],
    ["golangci-lint run --output.json.path gen/golangci.json --output.text.path=gen/golangci.txt ./...", ["/repo/gen/golangci.json", "/repo/gen/golangci.txt"]],
    ["golangci-lint run --out-format json:gen/golangci.json,checkstyle:gen/checkstyle.xml ./...", ["/repo/gen/golangci.json", "/repo/gen/checkstyle.xml"]],
    ["golangci-lint run ./...", []],
    ["osv-scanner --format sarif --output gen/osv.sarif -r .", ["/repo/gen/osv.sarif"]],
    ["go-licenses save ./... --save_path gen/licenses", ["/repo/gen/licenses"]],
    ["go-licenses report ./...", []],
    ["checkstyle -c config.xml -f xml -o gen/checkstyle.xml src", ["/repo/gen/checkstyle.xml"]],
    ["pmd check -d src -R rulesets/java/quickstart.xml -f xml -r gen/pmd.xml", ["/repo/gen/pmd.xml"]],
    ["pmd cpd --minimum-tokens 100 --dir src --format xml --report-file gen/cpd.xml", ["/repo/gen/cpd.xml"]],
    ["spotbugs -textui -xml:withMessages -output gen/spotbugs.xml target/classes", ["/repo/gen/spotbugs.xml"]],
    ["detekt --input src --report sarif:gen/detekt.sarif --report html:gen/detekt.html", ["/repo/gen/detekt.sarif", "/repo/gen/detekt.html"]],
    ["detekt --input src --baseline config/baseline.xml", []],
    ["detekt --input src --baseline config/baseline.xml --create-baseline", ["/repo/config/baseline.xml"]],
    ["ktlint --reporter=json,output=gen/ktlint.json 'src/**/*.kt'", ["/repo/gen/ktlint.json"]],
    ["ktlint --reporter=plain 'src/**/*.kt'", []],
    ["dependency-check --scan . --format JSON --out gen/dependency-check", ["/repo/gen/dependency-check"]],
    ["qodana scan --results-dir gen/qodana-results", ["/repo/gen/qodana-results"]],
    ["brakeman -f json -o gen/brakeman.json", ["/repo/gen/brakeman.json"]],
    ["bundle exec brakeman -o gen/brakeman.html", ["/repo/gen/brakeman.html"]],
    ["rubocop --format json --out gen/rubocop.json", ["/repo/gen/rubocop.json"]],
    ["rubocop --autocorrect", []],
    ["phpstan analyse --error-format=json --generate-baseline=gen/phpstan-baseline.neon src", ["/repo/gen/phpstan-baseline.neon"]],
    ["phpstan analyse --generate-baseline", ["/repo/phpstan-baseline.neon"]],
    ["phpstan analyse --generate-baseline src", ["/repo/phpstan-baseline.neon"]],
    ["phpstan analyse --generate-baseline --level=8 src", ["/repo/phpstan-baseline.neon"]],
    ["phpstan analyse src", []],
    ["psalm --report=gen/psalm.sarif src", ["/repo/gen/psalm.sarif"]],
    ["psalm --set-baseline=gen/psalm-baseline.xml src", ["/repo/gen/psalm-baseline.xml"]],
    ["phpmd src xml codesize --reportfile gen/phpmd.xml", ["/repo/gen/phpmd.xml"]],
    ["phan --output-mode json -o gen/phan.json", ["/repo/gen/phan.json"]],
    ["clang-tidy src/main.cpp --checks='*' --export-fixes=gen/fixes.yaml", ["/repo/gen/fixes.yaml"]],
    ["clang-tidy src/main.cpp --checks='*'", []],
    ["cppcheck --enable=all --xml --output-file=gen/cppcheck.xml src", ["/repo/gen/cppcheck.xml"]],
    ["cppcheck --cppcheck-build-dir=gen/cppcheck-build src", ["/repo/gen/cppcheck-build"]],
    ["oclint -report-type json -o gen/oclint.json src/main.m", ["/repo/gen/oclint.json"]],
    ["hlint src --report=gen/hlint.html", ["/repo/gen/hlint.html"]],
    ["hlint src --json", []],
    ["dialyzer --build_plt --output_plt gen/app.plt", ["/repo/gen/app.plt"]],
    ["infer run --results-dir gen/infer-out -- make", ["/repo/gen/infer-out"]],
    ["infer run -- make", ["/repo/infer-out"]],
    ["infer analyze --results-dir gen/infer-out", []],
    ["snyk test --sarif-file-output=gen/snyk.sarif", ["/repo/gen/snyk.sarif"]],
    ["snyk code test --json-file-output=gen/snyk.json", ["/repo/gen/snyk.json"]],
    ["snyk test --json", []],
    ["trivy fs --format sarif --output gen/trivy.sarif .", ["/repo/gen/trivy.sarif"]],
    ["trivy image --format json -o gen/trivy.json alpine:3.20", ["/repo/gen/trivy.json"]],
    ["trivy fs .", []],
    ["trivy version", []],
    ["sudo trivy config --output gen/trivy-config.json .", ["/repo/gen/trivy-config.json"]],
    ["grype dir:. -o sarif=gen/grype.sarif", ["/repo/gen/grype.sarif"]],
    ["grype dir:. -o json", []],
    ["syft dir:. -o spdx-json=gen/sbom.spdx.json", ["/repo/gen/sbom.spdx.json"]],
    ["syft dir:. -o cyclonedx-json", []],
    ["checkov -d . -o sarif --output-file-path gen/checkov", ["/repo/gen/checkov"]],
    ["checkov -d . -o json", []],
    ["tfsec . --format sarif --out gen/tfsec.sarif", ["/repo/gen/tfsec.sarif"]],
    ["kics scan -p . -o gen/kics --report-formats sarif", ["/repo/gen/kics"]],
    ["gitleaks detect --report-format sarif --report-path gen/gitleaks.sarif", ["/repo/gen/gitleaks.sarif"]],
    ["gitleaks git --report-path=gen/gitleaks.json .", ["/repo/gen/gitleaks.json"]],
    ["bearer scan . --format sarif --output gen/bearer.sarif", ["/repo/gen/bearer.sarif"]],
    ["ansible-lint --sarif-file gen/ansible-lint.sarif playbook.yml", ["/repo/gen/ansible-lint.sarif"]],
    ["codeql database create gen/codeql-db --language=javascript", ["/repo/gen/codeql-db"]],
    ["codeql database analyze gen/codeql-db --format=sarif-latest --output=gen/codeql.sarif", ["/repo/gen/codeql.sarif"]],
    ["codeql database interpret-results gen/codeql-db --format=csv --output=gen/codeql.csv", ["/repo/gen/codeql.csv"]],
    ["codeql database bundle gen/codeql-db", []],
    ["sonar-scanner -Dsonar.projectKey=app -Dsonar.working.directory=gen/.scannerwork", ["/repo/gen/.scannerwork"]],
    ["sonar-scanner -Dsonar.projectKey=app -Dsonar.scanner.dumpToFile=gen/sonar-dump.txt", ["/repo/gen/sonar-dump.txt"]],
    ["sonar-scanner -Dsonar.projectKey=app", []],
    ["cdxgen -t js -o gen/bom.json .", ["/repo/gen/bom.json"]],
    ["scancode --json-pp gen/scancode.json src", ["/repo/gen/scancode.json"]],
    ["scancode --csv gen/scancode.csv --html gen/scancode.html src", ["/repo/gen/scancode.csv", "/repo/gen/scancode.html"]],
    ["ort analyze -i . -o gen/ort-analyzer", ["/repo/gen/ort-analyzer"]],
    ["ort report -f SpdxDocument --ort-file gen/ort-analyzer/analyzer-result.yml -o gen/ort-reports", ["/repo/gen/ort-reports"]],
    ["scc --format json --output gen/scc.json .", ["/repo/gen/scc.json"]],
    ["scc .", []],
    ["cloc --json --out=gen/cloc.json .", ["/repo/gen/cloc.json"]],
    ["cloc .", []],
    ["shellcheck --format=json script.sh", []],
    ["hadolint --format json Dockerfile", []],
    ["staticcheck -f json ./...", []],
    ["npm audit --json", []],
    ["cargo clippy --message-format=json", []],
    ["eslint --output-file - src", []],
    ["trivy fs --output $DEST .", []],
    ["semgrep --config auto --output https://example.com/report.json src", []],
    ["cd gen && eslint --output-file eslint.json ../src", ["/repo/gen/eslint.json"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });
});
