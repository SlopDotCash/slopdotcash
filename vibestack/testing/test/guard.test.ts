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

describe("shellWrites tailwindcss", () => {
  it("counts the output file a Tailwind CLI run compiles to", () => {
    expect(shellWrites("tailwindcss -i src/input.css -o gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("tailwindcss -i src/input.css --output=spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
    expect(shellWrites("npx @tailwindcss/cli -i input.css -o test/traces/output.css", "/repo")).toEqual(["/repo/test/traces/output.css"]);
    expect(shellWrites("pnpm exec tailwindcss --input src/input.css --output gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("tailwindcss -ogen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("tailwindcss -mo gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("tailwindcss -i src/input.css -o gen/output.css --watch", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("tailwindcss build -i src/input.css -o gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("cd gen && tailwindcss -i ../src/input.css -o output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("tailwindcss -o gen/first.css -o gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("tailwindcss --cwd gen -o output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
    expect(shellWrites("tailwindcss -c gen/tailwind.config.js --content gen/index.html -o gen/output.css", "/repo")).toEqual(["/repo/gen/output.css"]);
  });

  it("counts the config files init creates", () => {
    expect(shellWrites("tailwindcss init", "/repo")).toEqual(["/repo/tailwind.config.js"]);
    expect(shellWrites("tailwindcss init gen/tailwind.config.js", "/repo")).toEqual(["/repo/gen/tailwind.config.js"]);
    expect(shellWrites("npx tailwindcss init -p", "/repo")).toEqual(["/repo/tailwind.config.js", "/repo/postcss.config.js"]);
    expect(shellWrites("tailwindcss init --ts", "/repo")).toEqual(["/repo/tailwind.config.ts"]);
  });

  it("does not count runs that print instead of writing", () => {
    expect(shellWrites("tailwindcss -i src/input.css", "/repo")).toEqual([]);
    expect(shellWrites("tailwindcss -o -", "/repo")).toEqual([]);
    expect(shellWrites("tailwindcss --output=-", "/repo")).toEqual([]);
    expect(shellWrites("tailwindcss --help -o gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("tailwindcss -h -o gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("tailwindcss canonicalize -o gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("tailwindcss -i src/input.css -- -o gen/output.css", "/repo")).toEqual([]);
    expect(shellWrites("tailwindcss -o", "/repo")).toEqual([]);
    expect(shellWrites("tailwindcss --input=--output", "/repo")).toEqual([]);
    expect(shellWrites("tailwindcss --config gen/tailwind.config.js -i src/input.css", "/repo")).toEqual([]);
    expect(shellWrites("tailwindcss init --help", "/repo")).toEqual([]);
  });
});
