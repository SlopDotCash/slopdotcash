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

describe("code generators and scaffolders", () => {
  it("counts the output directory a spec generator names", () => {
    expect(shellWrites("protoc --ts_out=gen api.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --python_out=grpc:gen api.proto", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("protoc --descriptor_set_out=gen/api.pb api.proto", "/repo")).toEqual(["/repo/gen/api.pb"]);
    expect(shellWrites("protoc api.proto", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator generate -i api.yaml -g typescript -o gen/client", "/repo")).toEqual(["/repo/gen/client"]);
    expect(shellWrites("openapi-generator validate -i gen/api.yaml", "/repo")).toEqual([]);
    expect(shellWrites("openapi-generator generate -i api.yaml -g go -o gen/client --dry-run", "/repo")).toEqual([]);
    expect(shellWrites("swagger-codegen generate -i api.yaml -l go --output gen/client", "/repo")).toEqual(["/repo/gen/client"]);
    expect(shellWrites("thrift --gen py --out gen api.thrift", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("mockgen -source=api.go -destination=gen/mock.go", "/repo")).toEqual(["/repo/gen/mock.go"]);
    expect(shellWrites("mockgen example.com/api Store", "/repo")).toEqual([]);
    expect(shellWrites("stringer -type=Kind -output=gen/kind_string.go", "/repo")).toEqual(["/repo/gen/kind_string.go"]);
    expect(shellWrites("buf build -o gen/image.bin", "/repo")).toEqual(["/repo/gen/image.bin"]);
    expect(shellWrites("buf lint", "/repo")).toEqual([]);
  });

  it("counts the working directory a config-driven generator writes under", () => {
    expect(shellWrites("cd gen && prisma generate", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && npx prisma generate", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && prisma migrate dev --name init", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && prisma migrate deploy", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && buf generate", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && sqlc generate", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && sqlc vet", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && orval --config orval.config.ts", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && graphql-codegen --config codegen.yml", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("drizzle-kit generate --out=gen/migrations", "/repo")).toEqual(["/repo/gen/migrations"]);
    expect(shellWrites("cd gen && relay-compiler --validate", "/repo")).toEqual([]);
    expect(shellWrites("relay-compiler --artifactDirectory gen/__generated__", "/repo")).toEqual(["/repo/gen/__generated__"]);
    expect(shellWrites("wire gen ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("wire check ./gen", "/repo")).toEqual([]);
    expect(shellWrites("ent generate ./gen/schema", "/repo")).toEqual(["/repo/gen/schema"]);
    expect(shellWrites("apollo codegen:generate gen/types", "/repo")).toEqual(["/repo/gen/types"]);
  });

  it("counts the directory a scaffolder creates", () => {
    expect(shellWrites("create-vite gen/app --template react-ts", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("npm create vite@latest gen/app -- --template react", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("pnpm create next-app gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("npx create-react-app gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("create-vite --template gen/react src/app", "/repo")).toEqual(["/repo/src/app"]);
    expect(shellWrites("cargo new gen/crate", "/repo")).toEqual(["/repo/gen/crate"]);
    expect(shellWrites("cargo generate --name gen/app --git https://example.com/tpl", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cargo build", "/repo")).toEqual([]);
    expect(shellWrites("django-admin startproject mysite gen", "/repo")).toEqual(["/repo/gen/mysite"]);
    expect(shellWrites("django-admin check", "/repo")).toEqual([]);
    expect(shellWrites("rails new gen/app --database=postgresql", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cd gen && rails generate model User", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("nest new gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("ng new app --directory gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("flutter create gen/app --org com.example", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("dotnet new webapi -o gen/api", "/repo")).toEqual(["/repo/gen/api"]);
    expect(shellWrites("dotnet new list", "/repo")).toEqual([]);
    expect(shellWrites("cookiecutter gh:user/tpl -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("copier copy gh:user/tpl gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cd gen && yo webapp", "/repo")).toEqual(["/repo/gen"]);
  });

  it("counts the manifest an init writes", () => {
    expect(shellWrites("git init gen/repo", "/repo")).toEqual(["/repo/gen/repo"]);
    expect(shellWrites("git -C gen init", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("git status", "/repo")).toEqual([]);
    expect(shellWrites("cd gen && npm init -y", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npm init vite@latest gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cd gen && pnpm init", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && bun init -y", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("deno init gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("cd gen && go mod init example.com/x", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("go generate ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("go generate -n ./gen", "/repo")).toEqual([]);
    expect(shellWrites("uv init gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("poetry new gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("composer create-project laravel/laravel gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("composer -d gen init", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("nuxt init gen/app", "/repo")).toEqual(["/repo/gen/app"]);
    expect(shellWrites("vue create gen/app", "/repo")).toEqual(["/repo/gen/app"]);
  });

  it("asks before generating into recorded evidence", () => {
    const kind = (command: string) => decide({ tool: "Bash", command, cwd: "/repo" }).kind;
    expect(kind("create-vite test/traces/app")).toBe("ask");
    expect(kind("cd test/traces && prisma generate")).toBe("ask");
    expect(kind("protoc --ts_out=test/traces api.proto")).toBe("ask");
    expect(kind("cd src && prisma generate")).toBe("allow");
    expect(kind("pnpm run prisma")).toBe("allow");
  });
});
