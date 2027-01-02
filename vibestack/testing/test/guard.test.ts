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

describe("shellWrites code generators", () => {
  it("counts the file a code generator writes", () => {
    expect(shellWrites("protoc -I proto --python_out=gen/python --go_out=gen/go service.proto", "/repo")).toEqual(["/repo/gen/python", "/repo/gen/go"]);
    expect(shellWrites("buf build -o gen/image.binpb", "/repo")).toEqual(["/repo/gen/image.binpb"]);
    expect(shellWrites("buf export example/module -o gen/exported", "/repo")).toEqual(["/repo/gen/exported"]);
    expect(shellWrites("thrift --gen py -out gen/gen-py service.thrift", "/repo")).toEqual(["/repo/gen/gen-py"]);
    expect(shellWrites("avro-tools compile schema schema.avsc gen/java", "/repo")).toEqual(["/repo/gen/java"]);
    expect(shellWrites("capnp compile -oc++:gen/cpp schema.capnp", "/repo")).toEqual(["/repo/gen/cpp"]);
    expect(shellWrites("flatc --cpp -o gen/cpp schema.fbs", "/repo")).toEqual(["/repo/gen/cpp"]);
    expect(shellWrites("apollo client:codegen gen/types.ts --target typescript", "/repo")).toEqual(["/repo/gen/types.ts"]);
    expect(shellWrites("mockgen -source service.go -destination gen/mock.go -package mock", "/repo")).toEqual(["/repo/gen/mock.go"]);
    expect(shellWrites("mockery --name Service --output gen/mocks", "/repo")).toEqual(["/repo/gen/mocks"]);
    expect(shellWrites("counterfeiter -o gen/fake.go service.go", "/repo")).toEqual(["/repo/gen/fake.go"]);
    expect(shellWrites("moq -out gen/mock.go . Service", "/repo")).toEqual(["/repo/gen/mock.go"]);
    expect(shellWrites("pegomock generate --output gen/mock.go example/pkg Service", "/repo")).toEqual(["/repo/gen/mock.go"]);
    expect(shellWrites("stringer -output gen/color_string.go -type Color", "/repo")).toEqual(["/repo/gen/color_string.go"]);
    expect(shellWrites("enumer -type Color -output gen/color_enumer.go", "/repo")).toEqual(["/repo/gen/color_enumer.go"]);
    expect(shellWrites("msgp -file model.go -o gen/model_gen.go", "/repo")).toEqual(["/repo/gen/model_gen.go"]);
    expect(shellWrites("jet -dsn postgres://localhost/app -path gen/jet", "/repo")).toEqual(["/repo/gen/jet"]);
    expect(shellWrites("xo schema postgres://localhost/app -o gen/models", "/repo")).toEqual(["/repo/gen/models"]);
    expect(shellWrites("sqlboiler --output gen/models psql", "/repo")).toEqual(["/repo/gen/models"]);
    expect(shellWrites("sequelize-auto -o gen/models -d appdb -h localhost -u app", "/repo")).toEqual(["/repo/gen/models"]);
    expect(shellWrites("sea-orm-cli generate entity -o gen/entities", "/repo")).toEqual(["/repo/gen/entities"]);
    expect(shellWrites("dotnet ef dbcontext scaffold Name=AppDb Microsoft.EntityFrameworkCore.SqlServer -o gen/Models", "/repo")).toEqual(["/repo/gen/Models"]);
    expect(shellWrites("dotnet ef migrations script -o gen/script.sql", "/repo")).toEqual(["/repo/gen/script.sql"]);
    expect(shellWrites("antlr4 -o gen/parser Grammar.g4", "/repo")).toEqual(["/repo/gen/parser"]);
    expect(shellWrites("bison --defines=gen/parser.h -o gen/parser.c parser.y", "/repo")).toEqual(["/repo/gen/parser.c", "/repo/gen/parser.h"]);
    expect(shellWrites("flex -o gen/lexer.c lexer.l", "/repo")).toEqual(["/repo/gen/lexer.c"]);
    expect(shellWrites("re2c -o gen/lexer.c lexer.re", "/repo")).toEqual(["/repo/gen/lexer.c"]);
    expect(shellWrites("peggy -o gen/parser.js grammar.peggy", "/repo")).toEqual(["/repo/gen/parser.js"]);
    expect(shellWrites("pbjs -t static-module -o gen/messages.js messages.proto", "/repo")).toEqual(["/repo/gen/messages.js"]);
    expect(shellWrites("json2ts -i schema.json -o gen/types.ts", "/repo")).toEqual(["/repo/gen/types.ts"]);
    expect(shellWrites("quicktype -o gen/types.ts schema.json", "/repo")).toEqual(["/repo/gen/types.ts"]);
    expect(shellWrites("datamodel-codegen --input schema.json --output gen/models.py", "/repo")).toEqual(["/repo/gen/models.py"]);
    expect(shellWrites("jsonschema2pojo --source schema.json --target gen/java", "/repo")).toEqual(["/repo/gen/java"]);
    expect(shellWrites("controller-gen object paths=./... output:object:dir=gen/deepcopy", "/repo")).toEqual(["/repo/gen/deepcopy"]);
    expect(shellWrites("cookiecutter template --output-dir gen/projects", "/repo")).toEqual(["/repo/gen/projects"]);
    expect(shellWrites("copier copy template gen/project", "/repo")).toEqual(["/repo/gen/project"]);
    expect(shellWrites("mason make feature --output-dir gen/project", "/repo")).toEqual(["/repo/gen/project"]);
    expect(shellWrites("sudo protoc --python_out=gen/python service.proto", "/repo")).toEqual(["/repo/gen/python"]);
    expect(shellWrites("cd gen && flatc --cpp -o cpp ../schema.fbs", "/repo")).toEqual(["/repo/gen/cpp"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("buf generate", "/repo")).toEqual([]);
    expect(shellWrites("buf lint", "/repo")).toEqual([]);
    expect(shellWrites("mockery --all", "/repo")).toEqual([]);
    expect(shellWrites("stringer -type Color", "/repo")).toEqual([]);
    expect(shellWrites("quicktype schema.json", "/repo")).toEqual([]);
    expect(shellWrites("protoc --plugin=protoc-gen-custom=gen/protoc-gen-custom service.proto", "/repo")).toEqual([]);
    expect(shellWrites("tree-sitter generate", "/repo")).toEqual([]);
  });
});
