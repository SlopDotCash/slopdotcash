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

describe("shellWrites terminal-session", () => {
  it("counts the file a terminal, session or serial-console tool writes, and only that file", () => {
    expect(shellWrites("script -q gen/typescript", "/repo")).toEqual(["/repo/gen/typescript"]);
    expect(shellWrites("asciinema rec gen/cast.cast", "/repo")).toEqual(["/repo/gen/cast.cast"]);
    expect(shellWrites("screen -L -Logfile gen/screen.log", "/repo")).toEqual(["/repo/gen/screen.log"]);
    expect(shellWrites("minicom -D /dev/ttyUSB0 -C gen/capture.log", "/repo")).toEqual(["/repo/gen/capture.log"]);
    expect(shellWrites("picocom --logfile gen/serial.log /dev/ttyUSB0", "/repo")).toEqual(["/repo/gen/serial.log"]);
    expect(shellWrites("tio --log-file gen/serial.log /dev/ttyUSB0", "/repo")).toEqual(["/repo/gen/serial.log"]);
    expect(shellWrites("putty -sessionlog gen/putty.log -ssh host", "/repo")).toEqual(["/repo/gen/putty.log"]);
    expect(shellWrites("plink -sessionlog gen/plink.log host", "/repo")).toEqual(["/repo/gen/plink.log"]);
    expect(shellWrites("ssh -E gen/ssh.log host", "/repo")).toEqual(["/repo/gen/ssh.log"]);
    expect(shellWrites("ttyrec gen/record", "/repo")).toEqual(["/repo/gen/record"]);
    expect(shellWrites("termtosvg gen/terminal.svg", "/repo")).toEqual(["/repo/gen/terminal.svg"]);
    expect(shellWrites("svg-term --in cast.cast --out gen/terminal.svg", "/repo")).toEqual(["/repo/gen/terminal.svg"]);
    expect(shellWrites("agg cast.cast gen/terminal.gif", "/repo")).toEqual(["/repo/gen/terminal.gif"]);
    expect(shellWrites("freeze -o gen/code.png code.txt", "/repo")).toEqual(["/repo/gen/code.png"]);
    expect(shellWrites("cd gen && asciinema rec cast.cast", "/repo")).toEqual(["/repo/gen/cast.cast"]);
    expect(shellWrites("sudo script -q gen/typescript", "/repo")).toEqual(["/repo/gen/typescript"]);
    expect(shellWrites("asciinema play cast.cast", "/repo")).toEqual([]);
    expect(shellWrites("ssh host", "/repo")).toEqual([]);
    expect(shellWrites("screen -Logfile -", "/repo")).toEqual([]);
    expect(shellWrites("screen -Logfile /dev/null", "/repo")).toEqual([]);
    expect(shellWrites("screen -Logfile https://example.com/out", "/repo")).toEqual([]);
    expect(shellWrites("screen -Logfile $OUT", "/repo")).toEqual([]);
    expect(shellWrites("screen --help", "/repo")).toEqual([]);
    expect(shellWrites("echo x > gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
    expect(shellWrites("echo x | tee gen/control.txt", "/repo")).toEqual(["/repo/gen/control.txt"]);
  });
});
