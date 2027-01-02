// Spec citation: Groovy (`groovy <file>` runs the named .groovy script) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.groovy", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent groovy", () => {
  it("acquires the script groovy runs", () => {
    expect([...run("groovy setup.groovy\n").included]).toEqual(["setup.groovy"]);
    expect([...run("groovy --indy setup.groovy\n").included]).toEqual(["setup.groovy"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("groovy missing.groovy\n").unacquired.length).toBe(1);
    expect(run("groovy https://example.com/setup.groovy\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("groovy --version\n").unacquired).toEqual([]);
    expect(run("groovy --help\n").unacquired).toEqual([]);
  });
});
