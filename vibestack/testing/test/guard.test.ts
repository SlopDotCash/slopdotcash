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

describe("shellWrites hexo", () => {
  it("counts the folder a hexo init sets up and the destination a hexo render writes", () => {
    expect(shellWrites("hexo init gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hexo init test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("hexo init .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("hexo init", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("cd gen && hexo init", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("cd sub && hexo init ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hexo init ./gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hexo init /abs/gen", "/repo")).toEqual(["/abs/gen"]);
    expect(shellWrites("hexo --cwd gen init blog", "/repo")).toEqual(["/repo/gen/blog"]);
    expect(shellWrites("hexo init blog --cwd gen", "/repo")).toEqual(["/repo/gen/blog"]);
    expect(shellWrites("hexo --cwd=gen init", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hexo --config gen/_config.yml init blog", "/repo")).toEqual(["/repo/blog"]);
    expect(shellWrites("hexo --safe --silent init gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hexo init gen extra", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hexo init -- gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hexo init \"\"", "/repo")).toEqual(["/repo"]);
    expect(shellWrites("pnpm exec hexo init gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("npx hexo init gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hexo render in.md -o gen/out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("hexo render --output test/traces/out.html", "/repo")).toEqual(["/repo/test/traces/out.html"]);
    expect(shellWrites("hexo render --output=gen/out.html in.md", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("hexo render -ogen/out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("hexo render -o=gen/out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("hexo render a.md b.md -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("hexo render -o out.html -o gen/out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("hexo --cwd gen render -o out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("cd sub && hexo render -o ../gen/out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
    expect(shellWrites("hexo render gen/in.md -o out.html", "/repo")).toEqual(["/repo/out.html"]);
    expect(shellWrites("hexo render --output /abs/out.html", "/repo")).toEqual(["/abs/out.html"]);
    expect(shellWrites("yarn hexo render -o gen/out.html", "/repo")).toEqual(["/repo/gen/out.html"]);
  });

  it("does not count other hexo subcommands or a render naming no output", () => {
    expect(shellWrites("hexo", "/repo")).toEqual([]);
    expect(shellWrites("hexo generate", "/repo")).toEqual([]);
    expect(shellWrites("hexo generate -d", "/repo")).toEqual([]);
    expect(shellWrites("hexo server -p 4000", "/repo")).toEqual([]);
    expect(shellWrites("hexo new page --path gen/about \"About me\"", "/repo")).toEqual([]);
    expect(shellWrites("hexo version", "/repo")).toEqual([]);
    expect(shellWrites("hexo help init", "/repo")).toEqual([]);
    expect(shellWrites("hexo init gen --help", "/repo")).toEqual([]);
    expect(shellWrites("hexo --help init gen", "/repo")).toEqual([]);
    expect(shellWrites("hexo init gen -v", "/repo")).toEqual([]);
    expect(shellWrites("hexo --version", "/repo")).toEqual([]);
    expect(shellWrites("hexo render in.md", "/repo")).toEqual([]);
    expect(shellWrites("hexo render -o", "/repo")).toEqual([]);
    expect(shellWrites("hexo render --output=", "/repo")).toEqual([]);
    expect(shellWrites("hexo render -o --safe", "/repo")).toEqual([]);
    expect(shellWrites("hexo render -- -o gen/out.html", "/repo")).toEqual([]);
    expect(shellWrites("hexo -- init gen", "/repo")).toEqual([]);
    expect(shellWrites("hexo config title gen", "/repo")).toEqual([]);
    expect(shellWrites("hexo clean", "/repo")).toEqual([]);
    expect(shellWrites("hexo deploy -g", "/repo")).toEqual([]);
    expect(shellWrites("hexo list post", "/repo")).toEqual([]);
    expect(shellWrites("hexo migrate gen", "/repo")).toEqual([]);
    expect(shellWrites("hexo publish gen", "/repo")).toEqual([]);
    expect(shellWrites("hexo render --config gen/custom.yml", "/repo")).toEqual([]);
    expect(shellWrites("hexo --cwd gen generate", "/repo")).toEqual([]);
    expect(shellWrites("hexo init -h gen", "/repo")).toEqual([]);
  });
});
