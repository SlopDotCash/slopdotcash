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

describe("shellWrites compodoc", () => {
  it("counts the folder Compodoc generates documentation into", () => {
    expect(shellWrites("compodoc -p tsconfig.json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json --output test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("compodoc --tsconfig tsconfig.json --output=.spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("compodoc -p tsconfig.json -dgen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json -d=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -ptsconfig.json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc --tsconfig=tsconfig.json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json", "/repo")).toEqual(["/repo/documentation"]);
    expect(shellWrites("cd gen && compodoc -p ../tsconfig.json", "/repo")).toEqual(["/repo/gen/documentation"]);
    expect(shellWrites("cd test/traces && compodoc -p ../../tsconfig.json", "/repo")).toEqual(["/repo/test/traces/documentation"]);
    expect(shellWrites("compodoc -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -c .compodocrc.json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc --config=.compodocrc.json", "/repo")).toEqual(["/repo/documentation"]);
    expect(shellWrites("compodoc -p tsconfig.json -d docs -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json -d gen -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json -e json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json --exportFormat=json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json -s -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json --serve --port 8080 -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -s -d gen", "/repo")).toEqual([]);
    expect(shellWrites("compodoc --serve -d gen", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -s", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -ts -d gen", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -p tsconfig.json -w -s -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json --watch --serve -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -t", "/repo")).toEqual([]);
    expect(shellWrites("compodoc --silent -n Docs", "/repo")).toEqual([]);
    expect(shellWrites("compodoc src", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -h", "/repo")).toEqual([]);
    expect(shellWrites("compodoc --help", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -V", "/repo")).toEqual([]);
    expect(shellWrites("compodoc --version", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -p tsconfig.json -d gen --help", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -p tsconfig.json -d gen -V", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -th", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -p tsconfig.json --coverageTest 70 -d gen", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -p tsconfig.json --coverageTest=70 -d gen", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -p tsconfig.json --coverageMinimumPerFile 50 -d gen", "/repo")).toEqual([]);
    expect(shellWrites("compodoc --files src/a.ts --coverageMinimumPerFile 50 -d gen", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -p tsconfig.json --coverageTestThresholdFail true -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json --coverageTestShowOnlyFailed -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p gen/tsconfig.json -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p gen/tsconfig.json", "/repo")).toEqual(["/repo/documentation"]);
    expect(shellWrites("compodoc -p tsconfig.json -a gen/assets -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json --assetsFolder gen/assets -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json -y gen/theme -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json --templates gen/tpl --includes gen/md -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json -n gen -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json --name=gen -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json -o -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -o gen", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -p tsconfig.json --open -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json --theme material --language en-US -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json --toggleMenuItems all -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json --navTabConfig gen -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json --unitTestCoverage gen/coverage.json -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json --customFavicon gen/favicon.ico --customLogo gen/logo.png -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json --gaID gen --gaSite gen --maxSearchResults 5 -d docs", "/repo")).toEqual(["/repo/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json --hideGenerator --disableSearch --minimal -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json --host localhost -r 8080 -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec compodoc -p tsconfig.json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx compodoc -p tsconfig.json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("yarn compodoc -p tsconfig.json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx compodoc -p tsconfig.json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("./node_modules/.bin/compodoc -p tsconfig.json -d gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd .spec-cache && compodoc -p ../tsconfig.json -d docs", "/repo")).toEqual(["/repo/.spec-cache/docs"]);
    expect(shellWrites("compodoc -p tsconfig.json -d /repo/gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json -d ../gen", "/repo")).toEqual(["/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json -d ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json -d 'my docs'", "/repo")).toEqual(["/repo/my docs"]);
    expect(shellWrites("compodoc -p tsconfig.json -d spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("compodoc -p tsconfig.json -d gen > log.txt", "/repo")).toEqual(["/repo/log.txt", "/repo/gen"]);
    expect(shellWrites("compodoc -p tsconfig.json -- -d gen", "/repo")).toEqual(["/repo/documentation"]);
    expect(shellWrites("compodoc -- -p tsconfig.json -d gen", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -p tsconfig.json -d", "/repo")).toEqual(["/repo/documentation"]);
    expect(shellWrites("compodoc -p tsconfig.json --output=", "/repo")).toEqual(["/repo/documentation"]);
    expect(shellWrites("compodoc -p tsconfig.json --output -t", "/repo")).toEqual(["/repo/documentation"]);
    expect(shellWrites("compodoc -tdgen -p tsconfig.json", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodoc -std gen -p tsconfig.json", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("compodocs -p tsconfig.json -d gen", "/repo")).toEqual([]);
    expect(shellWrites("echo compodoc -p tsconfig.json -d gen", "/repo")).toEqual([]);
    expect(shellWrites("compodoc -p tsconfig.json --outputx gen", "/repo")).toEqual(["/repo/documentation"]);
    expect(shellWrites("compodoc --outputx gen", "/repo")).toEqual([]);
  });
});
