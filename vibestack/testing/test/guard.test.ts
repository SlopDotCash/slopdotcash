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

describe("shellWrites angular", () => {
  it("counts the path an Angular build writes, named by --output-path", () => {
    expect(shellWrites("ng build --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --output-path test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("ng build --output-path=.spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("ng build app --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --output-path gen app", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng b --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng b app --output-path=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("pnpm exec ng build --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx ng build --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("yarn ng build --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("bunx ng build --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd gen && ng build --output-path .", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd test/traces && ng build --output-path api", "/repo")).toEqual(["/repo/test/traces/api"]);
    expect(shellWrites("ng build --output-path gen --output-path dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("ng build --output-path dist --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --output-path=gen --output-path dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("ng build -- --output-path gen", "/repo")).toEqual([]);
    expect(shellWrites("ng build --output-path gen -- --help", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --help", "/repo")).toEqual([]);
    expect(shellWrites("ng build --output-path gen --help", "/repo")).toEqual([]);
    expect(shellWrites("ng build --help=true --output-path gen", "/repo")).toEqual([]);
    expect(shellWrites("ng build --help=json --output-path gen", "/repo")).toEqual([]);
    expect(shellWrites("ng build --help=false --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --configuration production --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build -c production --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --configuration=production --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --ts-config gen/tsconfig.json --output-path dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("ng build --browser gen/main.ts --output-path dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("ng build --index gen/index.html --output-path dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("ng build --base-href /gen/ --output-path dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("ng build --output-hashing all --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --output-mode static --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --poll 1000 --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --define MODE=gen --output-path dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("ng build --styles gen/styles.css --output-path dist", "/repo")).toEqual(["/repo/dist"]);
    expect(shellWrites("ng build --watch --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --delete-output-path --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --delete-output-path=false --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --stats-json --output-path gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --output-path /tmp/gen", "/repo")).toEqual(["/tmp/gen"]);
    expect(shellWrites("ng build --output-path ../gen", "/repo")).toEqual(["/gen"]);
    expect(shellWrites("ng build --output-path ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("ng build --output-path 'my gen'", "/repo")).toEqual(["/repo/my gen"]);
    expect(shellWrites("ng build --output-path=", "/repo")).toEqual([]);
    expect(shellWrites("ng build --output-path", "/repo")).toEqual([]);
    expect(shellWrites("ng build", "/repo")).toEqual([]);
    expect(shellWrites("ng build app", "/repo")).toEqual([]);
    expect(shellWrites("ng serve --output-path gen", "/repo")).toEqual([]);
    expect(shellWrites("ng version", "/repo")).toEqual([]);
    expect(shellWrites("ng --help", "/repo")).toEqual([]);
    expect(shellWrites("ngx build --output-path gen", "/repo")).toEqual([]);
    expect(shellWrites("echo ng build --output-path gen", "/repo")).toEqual([]);
    expect(shellWrites("ng build --output-path gen > build.log", "/repo")).toEqual(["/repo/build.log", "/repo/gen"]);
    expect(shellWrites("ng build --output-path gen && echo x > test/traces/f", "/repo")).toEqual(["/repo/gen", "/repo/test/traces/f"]);
  });
});
