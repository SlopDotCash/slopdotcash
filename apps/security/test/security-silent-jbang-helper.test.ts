// Spec citation: JBang (`jbang <file>` and `jbang run <file>` compile and execute the named Java source file) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "Setup.java", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent jbang", () => {
  it("acquires the script jbang runs", () => {
    expect([...run("jbang Setup.java\n").included]).toEqual(["Setup.java"]);
    expect([...run("jbang run --fresh Setup.java\n").included]).toEqual(["Setup.java"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("jbang missing.java\n").unacquired.length).toBe(1);
    expect(run("jbang https://example.com/Setup.java\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("jbang --version\n").unacquired).toEqual([]);
    expect(run("jbang --help\n").unacquired).toEqual([]);
  });
});
