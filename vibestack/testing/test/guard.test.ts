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

describe("shellWrites pelican", () => {
  it("counts the directory a Pelican run writes", () => {
    expect(shellWrites("pelican -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican --output=test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("pelican content -o .spec-cache", "/repo")).toEqual(["/repo/.spec-cache"]);
    expect(shellWrites("pelican -s gen/pelicanconf.py -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican --settings=gen/pelicanconf.py --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican -t gen/theme -o test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("pelican --theme-path gen/theme --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican -ogen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican -o=gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican -do gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican -r -l -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican --autoreload --listen --port 8000 --bind 127.0.0.1 -o test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("pelican --delete-output-directory --output gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican -o output -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican --output /elsewhere/gen", "/repo")).toEqual(["/elsewhere/gen"]);
    expect(shellWrites("cd sub && pelican -o gen", "/repo")).toEqual(["/repo/sub/gen"]);
    expect(shellWrites("cd sub && pelican --output ../gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican --cache-path .spec-cache -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican -w gen/index.html -o test/traces", "/repo")).toEqual(["/repo/test/traces"]);
    expect(shellWrites("pelican --extra-settings SITENAME=x AUTHOR=y -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pelican content --relative-urls --ignore-cache -D -o gen", "/repo")).toEqual(["/repo/gen"]);
    expect(shellWrites("pnpm exec pelican -o gen", "/repo")).toEqual(["/repo/gen"]);
  });

  it("does not count a Pelican run that writes nowhere named", () => {
    expect(shellWrites("pelican", "/repo")).toEqual([]);
    expect(shellWrites("pelican content", "/repo")).toEqual([]);
    expect(shellWrites("pelican gen", "/repo")).toEqual([]);
    expect(shellWrites("pelican -s gen/pelicanconf.py", "/repo")).toEqual([]);
    expect(shellWrites("pelican --settings gen/pelicanconf.py -t gen/theme", "/repo")).toEqual([]);
    expect(shellWrites("pelican --theme-path=gen/theme", "/repo")).toEqual([]);
    expect(shellWrites("pelican -o", "/repo")).toEqual([]);
    expect(shellWrites("pelican --output=", "/repo")).toEqual([]);
    expect(shellWrites("pelican --output", "/repo")).toEqual([]);
    expect(shellWrites("pelican --cache-path gen", "/repo")).toEqual([]);
    expect(shellWrites("pelican -w gen/index.html", "/repo")).toEqual([]);
    expect(shellWrites("pelican --write-selected gen/index.html", "/repo")).toEqual([]);
    expect(shellWrites("pelican --help -o gen", "/repo")).toEqual([]);
    expect(shellWrites("pelican -o gen --help", "/repo")).toEqual([]);
    expect(shellWrites("pelican -h", "/repo")).toEqual([]);
    expect(shellWrites("pelican --version", "/repo")).toEqual([]);
    expect(shellWrites("pelican -o gen --version", "/repo")).toEqual([]);
    expect(shellWrites("pelican --print-settings -o gen", "/repo")).toEqual([]);
    expect(shellWrites("pelican --print-settings OUTPUT_PATH", "/repo")).toEqual([]);
    expect(shellWrites("pelican -- -o gen", "/repo")).toEqual([]);
    expect(shellWrites("pelican -p 8000 -b gen --listen", "/repo")).toEqual([]);
    expect(shellWrites("pelican --fatal errors --log-handler plain -s gen/pelicanconf.py", "/repo")).toEqual([]);
    expect(shellWrites("pelican --logs-dedup-min-level DEBUG content", "/repo")).toEqual([]);
  });
});
