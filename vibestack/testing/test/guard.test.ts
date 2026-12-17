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

describe("shellWrites buf", () => {
  it("counts the output a buf run writes", () => {
    expect(shellWrites("buf generate -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("buf generate --template buf.gen.yaml --output=test/traces proto", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("buf build -o gen/image.binpb", "/repo")).toEqual(["/repo/gen/image.binpb"]);
    expect(shellWrites("buf build --output=gen/image.json", "/repo")).toEqual(["/repo/gen/image.json"]);
    expect(shellWrites("buf export buf.build/acme/weather -o gen/proto", "/repo")).toEqual(["/repo/gen/proto"]);
    expect(shellWrites("buf export . --output gen/exported", "/repo")).toEqual(["/repo/gen/exported"]);
    expect(shellWrites("buf format proto -o gen/formatted", "/repo")).toEqual(["/repo/gen/formatted"]);
    expect(shellWrites("buf format proto/foo.proto --output=gen/foo.proto", "/repo")).toEqual(["/repo/gen/foo.proto"]);
    expect(shellWrites("buf format -w gen/foo.proto", "/repo")).toEqual(["/repo/gen/foo.proto"]);
    expect(shellWrites("buf format --write proto", "/repo")).toEqual(["/repo/proto"]);
    expect(shellWrites("buf curl --schema . -d '{\"name\":\"Bob\"}' -o gen/response.json https://example.com/foo.v1.Foo/Bar", "/repo")).toEqual(["/repo/gen/response.json"]);
    expect(shellWrites("buf curl --output=test/traces/response.json https://example.com/foo.v1.Foo/Bar", "/repo")).toEqual(["/repo/test/traces/response.json"]);
    expect(shellWrites("npx buf generate -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx @bufbuild/buf generate -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec buf build -o gen/image.binpb", "/repo")).toEqual(["/repo/gen/image.binpb"]);
    expect(shellWrites("bunx buf export . -o gen/proto", "/repo")).toEqual(["/repo/gen/proto"]);
    expect(shellWrites("cd apps/app && buf generate -o ../../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("buf generate -o build/gen -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("buf generate --template buf.gen.yaml --path proto/foo --type foo.v1.User -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("buf build --config buf.yaml --path proto --exclude-path proto/internal -o gen/image.binpb", "/repo")).toEqual(["/repo/gen/image.binpb"]);
    expect(shellWrites("buf generate -ogen/client", "/repo")).toEqual(["/repo/gen/client"]);
    expect(shellWrites("buf generate -o=gen/client", "/repo")).toEqual(["/repo/gen/client"]);
    expect(shellWrites("buf --timeout 30s generate -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("buf --debug --log-format json build -o gen/image.binpb", "/repo")).toEqual(["/repo/gen/image.binpb"]);
    expect(shellWrites("buf format -d -w gen/foo.proto", "/repo")).toEqual(["/repo/gen/foo.proto"]);
    expect(shellWrites("buf format -d gen/foo.proto -w", "/repo")).toEqual(["/repo/gen/foo.proto"]);
    expect(shellWrites("buf build -o gen/image.json#format=json", "/repo")).toEqual(["/repo/gen/image.json"]);
    expect(shellWrites("buf generate https://github.com/foo/bar.git -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("buf curl -H 'X-Test: 1' --protocol grpc -o gen/response.json https://example.com/foo.v1.Foo/Bar", "/repo")).toEqual(["/repo/gen/response.json"]);
    expect(shellWrites("buf generate -o /repo/gen", "/elsewhere")).toEqual(["/repo/gen"]);
    expect(shellWrites("buf convert example.proto --type=foo.Bar --from=payload.json --to=gen/output.binpb", "/repo")).toEqual(["/repo/gen/output.binpb"]);
    expect(shellWrites("buf convert example.proto --type foo.Bar --from payload.json --to test/traces/output.json", "/repo")).toEqual(["/repo/test/traces/output.json"]);
  });
});
