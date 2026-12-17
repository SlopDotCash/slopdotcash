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

describe("shellWrites mmdc", () => {
  it("counts the file Mermaid CLI writes, named by -o/--output or the input name with the format appended by default", () => {
    expect(shellWrites("mmdc -i diagram.mmd -o gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("mmdc -i diagram.mmd -o test/traces/diagram.svg", "/repo")).toEqual(["/repo/test/traces/diagram.svg"]);
    expect(shellWrites("mmdc --input diagram.mmd --output gen/diagram.png", "/repo")).toEqual(["/repo/gen/diagram.png"]);
    expect(shellWrites("mmdc --input=diagram.mmd --output=gen/diagram.pdf", "/repo")).toEqual(["/repo/gen/diagram.pdf"]);
    expect(shellWrites("mmdc -idiagram.mmd -ogen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("mmdc -i=diagram.mmd -o=gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("mmdc -i readme.template.md -o gen/readme.md", "/repo")).toEqual(["/repo/gen/readme.md"]);
    expect(shellWrites("mmdc -i gen/diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -i gen/diagram.mmd -e png", "/repo")).toEqual(["/repo/gen/diagram.mmd.png"]);
    expect(shellWrites("mmdc --input gen/diagram.mmd --outputFormat pdf", "/repo")).toEqual(["/repo/gen/diagram.mmd.pdf"]);
    expect(shellWrites("mmdc -i gen/diagram.mmd -epng", "/repo")).toEqual(["/repo/gen/diagram.mmd.png"]);
    expect(shellWrites("mmdc -i diagram.mmd -o -", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -i - -o gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("mmdc --input - --output -", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -i -", "/repo")).toEqual([]);
    expect(shellWrites("pnpm exec mmdc -i diagram.mmd -o gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("npx mmdc -i gen/diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("yarn mmdc -i diagram.mmd -o gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("bunx mmdc -i diagram.mmd -o test/traces/diagram.svg", "/repo")).toEqual(["/repo/test/traces/diagram.svg"]);
    expect(shellWrites("./node_modules/.bin/mmdc -i diagram.mmd -o gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("cd gen && mmdc -i diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("cd gen && mmdc -i diagram.mmd -o out.svg", "/repo")).toEqual(["/repo/gen/out.svg"]);
    expect(shellWrites("cd test/traces && mmdc -i diagram.mmd -o out.svg", "/repo")).toEqual(["/repo/test/traces/out.svg"]);
    expect(shellWrites("cd .spec-cache && mmdc -i diagram.mmd", "/repo")).toEqual(["/repo/.spec-cache/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -i diagram.mmd -o gen/a.svg -o gen/b.svg", "/repo")).toEqual(["/repo/gen/b.svg"]);
    expect(shellWrites("mmdc -i a.mmd -i gen/b.mmd", "/repo")).toEqual(["/repo/gen/b.mmd.svg"]);
    expect(shellWrites("mmdc --help", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -i diagram.mmd -o gen/diagram.svg --help", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -h", "/repo")).toEqual([]);
    expect(shellWrites("mmdc --version", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -V", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -i diagram.mmd -o gen/diagram.svg -V", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -qV -i diagram.mmd -o gen/diagram.svg", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -i diagram.mmd -- --help", "/repo")).toEqual(["/repo/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -i diagram.mmd -o gen/diagram.svg -- -o other.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("mmdc -c gen/config.json -i diagram.mmd -o dist/diagram.svg", "/repo")).toEqual(["/repo/dist/diagram.svg"]);
    expect(shellWrites("mmdc --configFile=gen/config.json -i gen/diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -C gen/style.css -i diagram.mmd -o dist/diagram.svg", "/repo")).toEqual(["/repo/dist/diagram.svg"]);
    expect(shellWrites("mmdc --cssFile gen/style.css -i gen/diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -p gen/puppeteer.json -i diagram.mmd -o dist/diagram.svg", "/repo")).toEqual(["/repo/dist/diagram.svg"]);
    expect(shellWrites("mmdc --puppeteerConfigFile=gen/puppeteer.json -i gen/diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -t dark -b transparent -i diagram.mmd -o gen/diagram.png", "/repo")).toEqual(["/repo/gen/diagram.png"]);
    expect(shellWrites("mmdc --theme=dark --backgroundColor=transparent -i gen/diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -w 800 -H 600 -s 2 --size 4000 -i diagram.mmd -o gen/diagram.png", "/repo")).toEqual(["/repo/gen/diagram.png"]);
    expect(shellWrites("mmdc --width=800 --height=600 --scale=2 -I gen-id -i gen/diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("mmdc --svgId gen -i diagram.mmd -o dist/diagram.svg", "/repo")).toEqual(["/repo/dist/diagram.svg"]);
    expect(shellWrites("mmdc --iconPacks @iconify-json/logos gen -i diagram.mmd -o dist/diagram.svg", "/repo")).toEqual(["/repo/dist/diagram.svg"]);
    expect(shellWrites("mmdc --iconPacksAndUrls logos#https://example.invalid/icons.json gen -i gen/diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -q -f -i diagram.mmd -o gen/diagram.pdf", "/repo")).toEqual(["/repo/gen/diagram.pdf"]);
    expect(shellWrites("mmdc --quiet --pdfFit -i gen/diagram.mmd -e pdf", "/repo")).toEqual(["/repo/gen/diagram.mmd.pdf"]);
    expect(shellWrites("mmdc -qo gen/diagram.svg -i diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("mmdc -qogen/diagram.svg -i diagram.mmd", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("mmdc -qi diagram.mmd -o gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("mmdc -i diagram.mmd -o /tmp/gen/diagram.svg", "/repo")).toEqual(["/tmp/gen/diagram.svg"]);
    expect(shellWrites("mmdc -i diagram.mmd -o ../gen/diagram.svg", "/repo")).toEqual(["/gen/diagram.svg"]);
    expect(shellWrites("mmdc -i diagram.mmd -o ./gen/diagram.svg", "/repo")).toEqual(["/repo/gen/diagram.svg"]);
    expect(shellWrites("mmdc -i diagram.mmd -o 'my gen/diagram.svg'", "/repo")).toEqual(["/repo/my gen/diagram.svg"]);
    expect(shellWrites("mmdc -i gen/diagram.mmd --output=", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -i gen/diagram.mmd -o", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -i gen/diagram.mmd -o -t dark", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -i gen/diagram.mmd -e gif", "/repo")).toEqual([]);
    expect(shellWrites("mmdc", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -q", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -o gen/diagram.svg", "/repo")).toEqual([]);
    expect(shellWrites("mmdc gen/diagram.mmd", "/repo")).toEqual([]);
    expect(shellWrites("mmdcs -i diagram.mmd -o gen/diagram.svg", "/repo")).toEqual([]);
    expect(shellWrites("echo mmdc -i diagram.mmd -o gen/diagram.svg", "/repo")).toEqual([]);
    expect(shellWrites("mmdc -i diagram.mmd --outputx gen/diagram.svg", "/repo")).toEqual(["/repo/diagram.mmd.svg"]);
    expect(shellWrites("mmdc -i diagram.mmd -o gen/diagram.svg > build.log", "/repo")).toEqual(["/repo/build.log", "/repo/gen/diagram.svg"]);
    expect(shellWrites("mmdc -i gen/diagram.mmd && echo x > test/traces/f", "/repo")).toEqual(["/repo/gen/diagram.mmd.svg", "/repo/test/traces/f"]);
    expect(shellWrites("mmdc -i diagram.mmd -o spec/lock.json", "/repo")).toEqual(["/repo/spec/lock.json"]);
  });
});
