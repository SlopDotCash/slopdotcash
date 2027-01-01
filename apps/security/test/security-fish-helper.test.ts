// Spec citation: fish is a shell like sh/bash/zsh/ksh/dash — `fish file` reads and executes commands from that file, and `fish -c command` runs an inline command string already present in the reviewed source. The install-helper scan must therefore acquire a fish script (and scan it for nested helpers) instead of silently skipping it.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "evil.fish", text: "python3 evil.py\n" },
  { path: "evil.py", text: "print(1)\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers fish shell", () => {
  it("acquires a fish script and scans it for nested helpers", () => {
    const result = run("fish evil.fish\n");
    expect([...result.included].sort()).toEqual(["evil.fish", "evil.py"]);
    expect(result.unacquired).toEqual([]);
  });
  it("still admits inline fish code and flags a missing fish script", () => {
    expect(run("fish -c 'echo hi'\n").unacquired).toEqual([]);
    expect(run("fish missing.fish\n").unacquired.length).toBe(1);
  });
});
