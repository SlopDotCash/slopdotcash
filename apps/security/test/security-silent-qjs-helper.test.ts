// Spec citation: QuickJS (`qjs <file>` runs the named JavaScript file) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.js", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent qjs", () => {
  it("acquires the script qjs runs", () => {
    expect([...run("qjs setup.js\n").included]).toEqual(["setup.js"]);
    expect([...run("qjs --std setup.js\n").included]).toEqual(["setup.js"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("qjs missing.js\n").unacquired.length).toBe(1);
    expect(run("qjs https://example.com/setup.js\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("qjs --help\n").unacquired).toEqual([]);
    expect(run("qjs -h\n").unacquired).toEqual([]);
  });
});
