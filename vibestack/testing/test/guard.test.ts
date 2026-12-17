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

describe("shellWrites protoc", () => {
  it("counts protoc output writes", () => {
    expect(shellWrites("protoc --cpp_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --python_out=test/traces proto/foo.proto", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("protoc --go_out=gen --go_opt=paths=source_relative proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --java_out=gen/java --kotlin_out=gen/kotlin proto/foo.proto", "/repo")).toEqual(["/repo/gen/java", "/repo/gen/kotlin"]);
    expect(shellWrites("protoc --csharp_out=gen --php_out=gen --ruby_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --pyi_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --js_out=import_style=commonjs,binary:gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --foo_out=enable_bar:gen/foo proto/foo.proto", "/repo")).toEqual(["/repo/gen/foo"]);
    expect(shellWrites("protoc --grpc_out=gen --plugin=protoc-gen-grpc=/usr/bin/grpc_cpp_plugin proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --ts_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --descriptor_set_out=gen/foo.desc proto/foo.proto", "/repo")).toEqual(["/repo/gen/foo.desc"]);
    expect(shellWrites("protoc --include_imports --descriptor_set_out=gen/foo.desc proto/foo.proto", "/repo")).toEqual(["/repo/gen/foo.desc"]);
    expect(shellWrites("protoc -ogen/foo.desc proto/foo.proto", "/repo")).toEqual(["/repo/gen/foo.desc"]);
    expect(shellWrites("protoc -o=gen/foo.desc proto/foo.proto", "/repo")).toEqual(["/repo/gen/foo.desc"]);
    expect(shellWrites("protoc --dependency_out=gen/foo.d --cpp_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen/foo.d", "/repo/gen"]);
    expect(shellWrites("protoc --source_code_info_out=gen/foo.info proto/foo.proto", "/repo")).toEqual(["/repo/gen/foo.info"]);
    expect(shellWrites("npx protoc --cpp_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec protoc --cpp_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx protoc --cpp_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("/usr/bin/protoc --cpp_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd apps/app && protoc --cpp_out=../../gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --cpp_out=/repo/gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --cpp_out=dllexport_decl=FOO_EXPORT:gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --cpp_out=gen/archive.zip proto/foo.proto", "/repo")).toEqual(["/repo/gen/archive.zip"]);
    expect(shellWrites("protoc --java_out=gen/app.jar proto/foo.proto", "/repo")).toEqual(["/repo/gen/app.jar"]);
    expect(shellWrites("protoc -Iproto -I gen/imports --cpp_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --descriptor_set_in=gen/in.desc --cpp_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --error_format=gcc --cpp_out=gen proto/foo.proto", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count protoc non-output flags", () => {
    expect(shellWrites("protoc proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --proto_path=proto proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc -Igen proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc -I gen proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --descriptor_set_in=gen/in.desc proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --go_opt=paths=source_relative proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --plugin=protoc-gen-grpc=/usr/bin/grpc_cpp_plugin proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --cpp_out gen proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --cpp_out= proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --cpp_out=dllexport_decl=FOO: proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --descriptor_set_out= proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc -o proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --cpp_out=/dev/null proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --cpp_out=/dev/stdout proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --help --cpp_out=gen", "/repo")).toEqual([]);
    expect(shellWrites("protoc -h --cpp_out=gen", "/repo")).toEqual([]);
    expect(shellWrites("protoc --version --cpp_out=gen", "/repo")).toEqual([]);
    expect(shellWrites("protoc -- --cpp_out=gen", "/repo")).toEqual([]);
    expect(shellWrites("protoc --decode=foo.Bar proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --encode=foo.Bar proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --print_free_field_numbers proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("echo protoc --cpp_out=gen proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("buf generate", "/repo")).toEqual([]);
    expect(shellWrites("protoc-gen-go --cpp_out=gen proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --cpp_opt=dllexport_decl=FOO proto/foo.proto", "/repo")).toEqual([]);
    expect(shellWrites("protoc --experimental_allow_proto3_optional proto/foo.proto", "/repo")).toEqual([]);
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
