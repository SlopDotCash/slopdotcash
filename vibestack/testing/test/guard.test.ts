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

describe("shellWrites api-tools", () => {
  it("counts the file an API test, mock or API-description tool writes, and only that file", () => {
    expect(shellWrites("newman run collection.json -r json --reporter-json-export gen/report.json", "/repo")).toEqual(["/repo/gen/report.json"]);
    expect(shellWrites("newman run collection.json -r junit --reporter-junit-export gen/report.xml", "/repo")).toEqual(["/repo/gen/report.xml"]);
    expect(shellWrites("redocly build-docs openapi.yaml -o gen/index.html", "/repo")).toEqual(["/repo/gen/index.html"]);
    expect(shellWrites("redocly bundle openapi.yaml --output gen/bundled.yaml", "/repo")).toEqual(["/repo/gen/bundled.yaml"]);
    expect(shellWrites("spectral lint openapi.yaml -o gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("openapi-generator generate -i openapi.yaml -g python -o gen/client", "/repo")).toEqual(["/repo/gen/client"]);
    expect(shellWrites("swagger-codegen generate -i openapi.yaml -l go -o gen/client", "/repo")).toEqual(["/repo/gen/client"]);
    expect(shellWrites("oapi-codegen -o gen/api.gen.go openapi.yaml", "/repo")).toEqual(["/repo/gen/api.gen.go"]);
    expect(shellWrites("hurl --report-json gen/report test.hurl", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("hurl --report-html gen/report test.hurl", "/repo")).toEqual(["/repo/gen/report"]);
    expect(shellWrites("schemathesis run https://example.com/openapi.json --junit-xml gen/report.xml", "/repo")).toEqual(["/repo/gen/report.xml"]);
    expect(shellWrites("dredd apiary.apib https://example.com --output gen/report.txt", "/repo")).toEqual(["/repo/gen/report.txt"]);
    expect(shellWrites("buf generate -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && redocly bundle ../openapi.yaml -o bundled.yaml", "/repo")).toEqual(["/repo/gen/bundled.yaml"]);
    expect(shellWrites("sudo newman run collection.json --reporter-json-export gen/report.json", "/repo")).toEqual(["/repo/gen/report.json"]);
    expect(shellWrites("newman run collection.json", "/repo")).toEqual([]);
    expect(shellWrites("redocly lint openapi.yaml", "/repo")).toEqual([]);
    expect(shellWrites("newman --reporter-json-export -", "/repo")).toEqual([]);
    expect(shellWrites("newman --reporter-json-export /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("newman --reporter-json-export https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("newman --reporter-json-export $OUT", "/repo")).toEqual([]);
    expect(shellWrites("newman --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
