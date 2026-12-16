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

describe("shellWrites ffmpeg", () => {
  it("counts the outputs ffmpeg writes", () => {
    expect(shellWrites("ffmpeg -y -i in.wav gen/out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("ffmpeg -i in.wav gen/out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("ffmpeg -n -i in.wav gen/out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("ffmpeg -y -i in.wav -c copy gen/out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("ffmpeg -y -ss 0 -i in.wav -t 0.05 -map 0 -metadata title=x gen/out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("ffmpeg -y -i in.wav -c:a pcm_s16le -b:a 64k -ar 8000 -ac 1 gen/out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("ffmpeg -y -i in.wav -filter_complex [0:a]aresample=8000[a] -map [a] gen/out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("ffmpeg -y -f lavfi -i sine=duration=0.1 gen/out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("ffmpeg -y -i in.wav gen/a.wav gen/b.wav", "/repo")).toEqual(["/repo/gen/a.wav", "/repo/gen/b.wav"]);
    expect(shellWrites("ffmpeg -y gen/out.wav -i in.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("ffmpeg -y -i in.wav -- gen/out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
    expect(shellWrites("ffmpeg -y -i in.wav -progress gen/prog.txt out.wav", "/repo")).toEqual(["/repo/gen/prog.txt", "/repo/out.wav"]);
    expect(shellWrites("cd gen && ffmpeg -y -i ../in.wav out.wav", "/repo")).toEqual(["/repo/gen/out.wav"]);
  });

  it("does not count ffmpeg forms that write no named file", () => {
    expect(shellWrites("ffmpeg -y gen/out.wav", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -h gen/out.wav", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -version gen/out.wav", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -formats gen/out.wav", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -codecs gen/out.wav", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -y -i in.wav -f null -", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -y -i in.wav pipe:1", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -y -i in.wav https://example.com/out.wav", "/repo")).toEqual([]);
    expect(shellWrites("ffmpeg -y -i in.wav -progress - out.wav", "/repo")).toEqual(["/repo/out.wav"]);
  });
});
