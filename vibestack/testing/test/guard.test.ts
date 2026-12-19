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

describe("commands that run other commands", () => {
  const root = new URL("../../..", import.meta.url).pathname.replace(/\/$/, "");
  const kind = (command: string) => decide({ tool: "Bash", command, cwd: root }).kind;
  // spec/lock.json is tool-owned (deny), test/traces/ is recorded evidence and a test file needs the user's
  // word to delete (ask): every spelling below runs one of those, however deeply it is wrapped.
  const wrapped: [string, string][] = [
    ["bash -c 'echo x > spec/lock.json'", "deny"],
    ["sh -c 'rm test/traces/run1.json'", "ask"],
    ["zsh -lc 'rm test/foo.test.ts'", "ask"],
    ["dash -eux -c 'tee spec/lock.json'", "deny"],
    ["/bin/bash --login -c 'sed -i s/a/b/ spec/lock.json'", "deny"],
    ["bash -c 'rm \"$1\"' _ test/foo.test.ts", "ask"],
    ["sh -c 'cd test && rm traces/run1.json'", "ask"],
    ["eval 'rm test/foo.test.ts'", "ask"],
    ["eval rm test/foo.test.ts", "ask"],
    ["echo $(rm test/foo.test.ts)", "ask"],
    ["echo `rm test/foo.test.ts`", "ask"],
    ["x=$(tee spec/lock.json)", "deny"],
    ['echo "$(rm test/foo.test.ts)"', "ask"],
    ["diff <(rm test/foo.test.ts) /dev/null", "ask"],
    ["tee >(cat > spec/lock.json)", "deny"],
    ["cat <<EOF\n$(rm test/foo.test.ts)\nEOF", "ask"],
    ["xargs rm test/foo.test.ts", "ask"],
    ["printf 'x\\n' | xargs -0 rm -f test/traces/run1.json", "ask"],
    ["xargs -I{} tee spec/lock.json", "deny"],
    ["parallel rm ::: test/foo.test.ts", "ask"],
    ["parallel -j4 'rm {}' ::: test/foo.test.ts", "ask"],
    ["timeout 5 rm test/foo.test.ts", "ask"],
    ["timeout -k 2s 5s tee spec/lock.json", "deny"],
    ["timeout --signal=KILL 5 rm test/traces/run1.json", "ask"],
    ["stdbuf -oL rm test/foo.test.ts", "ask"],
    ["stdbuf -i 0 -e L tee spec/lock.json", "deny"],
    ["ionice -c 2 -n 7 rm test/foo.test.ts", "ask"],
    ["chrt -f 10 rm test/foo.test.ts", "ask"],
    ["taskset -c 0-3 rm test/foo.test.ts", "ask"],
    ["taskset 0x3 tee spec/lock.json", "deny"],
    ["setsid rm test/foo.test.ts", "ask"],
    ["flock /tmp/lock rm test/foo.test.ts", "ask"],
    ["flock -w 5 /tmp/lock tee spec/lock.json", "deny"],
    ["flock /tmp/lock -c 'rm test/foo.test.ts'", "ask"],
    ["doas -u root rm test/foo.test.ts", "ask"],
    ["pkexec rm test/foo.test.ts", "ask"],
    ["runuser -u root -- rm test/foo.test.ts", "ask"],
    ["runuser root -c 'tee spec/lock.json'", "deny"],
    ["su root -c 'rm test/foo.test.ts'", "ask"],
    ["su -c 'rm test/traces/run1.json' root", "ask"],
    ["nsenter -t 1 -m rm test/foo.test.ts", "ask"],
    ["unshare -rm tee spec/lock.json", "deny"],
    ["systemd-run --scope rm test/foo.test.ts", "ask"],
    ["watch -n 2 rm test/foo.test.ts", "ask"],
    ["watch 'rm test/traces/run1.json'", "ask"],
    ["env -S 'rm test/foo.test.ts'", "ask"],
    ["script -qc 'rm test/foo.test.ts' /dev/null", "ask"],
    ["tmux run-shell 'rm test/foo.test.ts'", "ask"],
    ["tmux split-window -p 30 'rm test/foo.test.ts'", "ask"],
    ["tmux split-window -l 10 -e FOO=bar 'rm test/foo.test.ts'", "ask"],
    ["tmux new-session -d -x 80 -y 24 'rm test/foo.test.ts'", "ask"],
    ["echo $(( $(rm test/foo.test.ts) + 1 ))", "ask"],
    ["echo \"$(( `rm test/foo.test.ts` + 1 ))\"", "ask"],
    ["screen -dmS work rm test/foo.test.ts", "ask"],
    ["busybox rm test/foo.test.ts", "ask"],
    ["pnpm exec rm test/foo.test.ts", "ask"],
    ["sudo timeout 5 bash -c 'rm test/foo.test.ts'", "ask"],
    ["xargs sh -c 'rm \"$1\"' _ test/foo.test.ts", "ask"],
    ["bash -c 'vibestack accept --unproved'", "ask"],
    ["timeout 5 vibestack remote gc --yes", "ask"],
  ];
  it("reads through every delegating spelling to the command that runs", () => {
    for (const [command, want] of wrapped) expect(kind(command), command).toBe(want);
  });

  it("leaves literal text, queries and harmless wrapped commands alone", () => {
    for (const command of [
      "bash -c 'echo hello'",
      "bash script.sh",
      "echo '$(rm test/foo.test.ts)'",
      "echo '`rm test/foo.test.ts`'",
      "cat <<'EOF'\n$(rm test/foo.test.ts)\nEOF",
      "xargs echo test/foo.test.ts",
      "timeout 5 ls test",
      "command -v rm",
      "command -V rm test/foo.test.ts",
      "flock /tmp/lock ls test",
      "su root -c 'ls test'",
      "watch -n 2 ls test",
      "echo $((1 + 2))",
      "parallel --dry-run rm ::: test/foo.test.ts",
      "busybox --list",
      "tmux ls",
      "bash -c 'rm notes.txt'",
    ]) expect(kind(command), command).toBe("allow");
  });

  it("counts the wrapped command's own writes and deletes", () => {
    expect(shellWrites("xargs tee spec/lock.json", root)).toEqual([`${root}/spec/lock.json`]);
    expect(shellWrites("timeout 5 tee spec/lock.json", root)).toEqual([`${root}/spec/lock.json`]);
  });
});
