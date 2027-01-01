// Spec citation: SWI-Prolog (`swipl <file>` loads the named Prolog file and runs its directives/initialization, as do `-s <file>`/`-l <file>`/`-f <file>`) executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.pl", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent swipl", () => {
  it("acquires the script swipl loads", () => {
    expect([...run("swipl setup.pl\n").included]).toEqual(["setup.pl"]);
    expect([...run("swipl -q -s setup.pl\n").included]).toEqual(["setup.pl"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("swipl missing.pl\n").unacquired.length).toBe(1);
    expect(run("swipl https://example.com/setup.pl\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("swipl --version\n").unacquired).toEqual([]);
    expect(run("swipl --help\n").unacquired).toEqual([]);
  });
});
