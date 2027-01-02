// Spec citation: pike (`pike <file>` runs the named Pike script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.pike", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent pike", () => {
  it("acquires the script pike runs", () => {
    expect([...run("pike setup.pike\n").included]).toEqual(["setup.pike"]);
    expect([...run("pike -DDEBUG setup.pike\n").included]).toEqual(["setup.pike"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("pike missing.pike\n").unacquired.length).toBe(1);
    expect(run("pike https://example.com/setup.pike\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("pike --version\n").unacquired).toEqual([]);
    expect(run("pike --help\n").unacquired).toEqual([]);
  });
});
