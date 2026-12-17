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

describe("shellWrites openapi-generator", () => {
  it("counts the output an openapi-generator run writes", () => {
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch --output=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("openapi-generator-cli meta -o gen/templates", "/repo")).toEqual(["/repo/gen/templates"]);
    expect(shellWrites("openapi-generator-cli meta --output=gen/meta", "/repo")).toEqual(["/repo/gen/meta"]);
    expect(shellWrites("openapi-generator-cli author template -o gen/templates", "/repo")).toEqual(["/repo/gen/templates"]);
    expect(shellWrites("openapi-generator-cli author template --output test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("openapi-generator-cli config-help -o gen/config-help.txt", "/repo")).toEqual(["/repo/gen/config-help.txt"]);
    expect(shellWrites("openapi-generator-cli config-help --output=gen/help.md", "/repo")).toEqual(["/repo/gen/help.md"]);
    expect(shellWrites("npx openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx @openapitools/openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec openapi-generator-cli generate -i petstore.yaml -g typescript-fetch --output gen/client", "/repo")).toEqual(["/repo/gen/client"]);
    expect(shellWrites("bunx openapi-generator-cli meta -o gen/meta", "/repo")).toEqual(["/repo/gen/meta"]);
    expect(shellWrites("cd apps/app && openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -o ../../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -o build/client -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -c config.json -t templates --additional-properties npmName=client --package-name client -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch --additional-properties=supportsES6=true --type-mappings string=String --import-mappings Pet=com.example.Pet -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("openapi-generator-cli generate -i https://example.com/petstore.yaml -g typescript-fetch -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -ogen/client", "/repo")).toEqual(["/repo/gen/client"]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -o=gen/client", "/repo")).toEqual(["/repo/gen/client"]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch --dry-run=false -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch --skip-overwrite --minimal-update -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -o /repo/gen", "/elsewhere")).toEqual(["/repo/gen"]);
  });

  it("does not count runs that write no output", () => {
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -c config.json", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli validate -i petstore.yaml -o gen", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli list -s", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli version", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli help generate", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli batch --root-dir gen", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli author -o gen", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli author template", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli meta", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli config-help", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -o gen --dry-run", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate --dry-run -i petstore.yaml -g typescript-fetch -o gen", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate -o gen --help", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate -h -o gen", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate --version -o gen", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate -- -o gen", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -o", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -o --skip-overwrite", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch --output=", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate --config=--output", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli generate -i petstore.yaml -g typescript-fetch -t gen/templates", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator-cli -o gen generate -i petstore.yaml", "/repo")).toEqual([]);
    expect(shellWrites("echo generate -o gen", "/repo")).toEqual([]);
    expect(shellWrites("openapi-typescript petstore.yaml -o gen/types.ts", "/repo")).toEqual([]);
  });
});
