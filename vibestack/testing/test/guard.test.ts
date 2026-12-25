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

describe("shellWrites download tools", () => {
  it("counts the file a download tool writes", () => {
    const cases: [string, string[]][] = [
      ["curl -o gen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["curl --output gen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["curl --output=gen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["curl -ogen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["curl -sLo gen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["curl -O https://example.com/files/f.zip", ["/repo/f.zip"]],
      ["curl --remote-name --output-dir gen https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["curl --url https://example.com/f.zip -O", ["/repo/f.zip"]],
      ["curl -D gen/headers.txt -o gen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip", "/repo/gen/headers.txt"]],
      ["curl -c gen/cookies.txt https://example.com/f.zip", ["/repo/gen/cookies.txt"]],
      ["curl --trace gen/trace.log -O https://example.com/f.zip", ["/repo/f.zip", "/repo/gen/trace.log"]],
      ["curl -H 'Accept: application/zip' -o gen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["wget https://example.com/f.zip", ["/repo/f.zip"]],
      ["wget -P gen https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["wget -O gen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["wget -o gen/log.txt https://example.com/f.zip", ["/repo/f.zip", "/repo/gen/log.txt"]],
      ["wget https://example.com/", ["/repo/index.html"]],
      ["wget -i urls.txt -P gen", ["/repo/gen/index.html"]],
      ["wget --header='X-Test: 1' -P gen https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["aria2c https://example.com/f.zip", ["/repo/f.zip"]],
      ["aria2c -d gen https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["aria2c -d gen -o out.zip https://example.com/f.zip", ["/repo/gen/out.zip"]],
      ["aria2c --dir=gen --out=out.zip https://example.com/f.zip", ["/repo/gen/out.zip"]],
      ["aria2c -l gen/log.txt https://example.com/f.zip", ["/repo/f.zip", "/repo/gen/log.txt"]],
      ["aria2c --index-out=1=gen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["axel https://example.com/f.zip", ["/repo/f.zip"]],
      ["axel -o gen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["axel -o gen/ https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["axel -n 4 -o gen/f.zip https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["yt-dlp https://example.com/watch?v=1", ["/repo/%(title)s.%(ext)s"]],
      ["yt-dlp -P gen https://example.com/watch?v=1", ["/repo/gen/%(title)s.%(ext)s"]],
      ["yt-dlp -o 'gen/%(title)s.%(ext)s' https://example.com/watch?v=1", ["/repo/gen/%(title)s.%(ext)s"]],
      ["youtube-dl -o gen/v.mp4 https://example.com/watch?v=1", ["/repo/gen/v.mp4"]],
      ["yt-dlp --download-archive gen/archive.txt -P gen https://example.com/watch?v=1", ["/repo/gen/%(title)s.%(ext)s", "/repo/gen/archive.txt"]],
      ["cd gen && curl -O https://example.com/f.zip", ["/repo/gen/f.zip"]],
      ["sudo wget -P gen https://example.com/f.zip", ["/repo/gen/f.zip"]],
    ];
    for (const [command, expected] of cases) expect(shellWrites(command, "/repo"), command).toEqual(expected);
  });

  it("does not count download runs that name no new file here", () => {
    const cases = [
      "curl https://example.com/f.zip",
      "curl -o - https://example.com/f.zip",
      "curl -O https://example.com/",
      "curl --help -o gen/f.zip",
      "curl -V",
      "wget -O - https://example.com/f.zip",
      "wget --spider https://example.com/f.zip",
      "aria2c --dry-run https://example.com/f.zip",
      "aria2c 'magnet:?xt=urn:btih:abc'",
      "yt-dlp -o - https://example.com/watch?v=1",
      "yt-dlp --simulate https://example.com/watch?v=1",
      "yt-dlp -F https://example.com/watch?v=1",
      "tar -cf gen/out.tar in.txt",
      "pandoc in.md -o gen/out.pdf",
      "echo x > gen/f",
    ];
    for (const command of cases.slice(0, -1)) expect(shellWrites(command, "/repo"), command).toEqual([]);
    expect(shellWrites(cases.at(-1)!, "/repo")).toEqual(["/repo/gen/f"]);
  });
});
