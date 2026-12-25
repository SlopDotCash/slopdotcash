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

describe("shellWrites terminal, session or serial-console tools", () => {
  it("counts the file a terminal, session or serial-console tool writes", () => {
    expect(shellWrites("asciinema rec gen/demo.cast", "/repo")).toEqual(["/repo/gen/demo.cast"]);
    expect(shellWrites("asciinema rec -t Demo --overwrite gen/demo.cast", "/repo")).toEqual(["/repo/gen/demo.cast"]);
    expect(shellWrites("script -q -c make gen/typescript", "/repo")).toEqual(["/repo/gen/typescript"]);
    expect(shellWrites("script --log-out gen/session.log", "/repo")).toEqual(["/repo/gen/session.log"]);
    expect(shellWrites("ttyrec gen/session.tty", "/repo")).toEqual(["/repo/gen/session.tty"]);
    expect(shellWrites("termtosvg gen/demo.svg", "/repo")).toEqual(["/repo/gen/demo.svg"]);
    expect(shellWrites("agg gen/demo.cast gen/demo.gif", "/repo")).toEqual(["/repo/gen/demo.gif"]);
    expect(shellWrites("screen -L -Logfile gen/screen.log", "/repo")).toEqual(["/repo/gen/screen.log"]);
    expect(shellWrites("minicom -D /dev/ttyUSB0 -C gen/capture.txt", "/repo")).toEqual(["/repo/gen/capture.txt"]);
    expect(shellWrites("picocom --logfile gen/serial.log /dev/ttyUSB0", "/repo")).toEqual(["/repo/gen/serial.log"]);
    expect(shellWrites("tio --log --log-file gen/serial.log /dev/ttyUSB0", "/repo")).toEqual(["/repo/gen/serial.log"]);
    expect(shellWrites("vhs new gen/demo.tape", "/repo")).toEqual(["/repo/gen/demo.tape"]);
    expect(shellWrites("freeze main.go -o gen/code.png", "/repo")).toEqual(["/repo/gen/code.png"]);
    expect(shellWrites("silicon main.rs -o gen/code.png", "/repo")).toEqual(["/repo/gen/code.png"]);
    expect(shellWrites("sudo asciinema rec gen/demo.cast", "/repo")).toEqual(["/repo/gen/demo.cast"]);
    expect(shellWrites("cd gen && agg demo.cast demo.gif", "/repo")).toEqual(["/repo/gen/demo.gif"]);
  });

  it("does not count runs naming no new local file", () => {
    expect(shellWrites("asciinema play gen/demo.cast", "/repo")).toEqual([]);
    expect(shellWrites("script --help", "/repo")).toEqual([]);
    expect(shellWrites("tmux new-session -d -s work", "/repo")).toEqual([]);
    expect(shellWrites("screen -r", "/repo")).toEqual([]);
    expect(shellWrites("minicom -D /dev/ttyUSB0", "/repo")).toEqual([]);
    expect(shellWrites("agg gen/demo.cast", "/repo")).toEqual([]);
  });
});
