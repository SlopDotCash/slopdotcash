// Spec citation: Factor (`factor [Factor arguments] [script] [script arguments]`) loads and executes the named .factor script, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command. A bare numeric argument is GNU coreutils factor, not a script.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.factor", text: "USING: io ; \"hi\" print\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent factor", () => {
  it("acquires the script factor loads", () => {
    expect([...run("factor setup.factor\n").included]).toEqual(["setup.factor"]);
    expect([...run("factor -no-user-init setup.factor\n").included]).toEqual(["setup.factor"]);
    expect([...run("factor setup.factor arg1\n").included]).toEqual(["setup.factor"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("factor missing.factor\n").unacquired.length).toBe(1);
    expect(run("factor https://example.com/setup.factor\n").unacquired.length).toBe(1);
  });
  it("still admits help probes and coreutils factor", () => {
    expect(run("factor -help\n").unacquired).toEqual([]);
    expect(run("factor 60\n").unacquired).toEqual([]);
  });
});
