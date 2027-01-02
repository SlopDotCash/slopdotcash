// Spec citation: gst (`gst <file>` runs the named GNU Smalltalk script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.st", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent gst", () => {
  it("acquires the script gst runs", () => {
    expect([...run("gst setup.st\n").included]).toEqual(["setup.st"]);
    expect([...run("gst -q setup.st\n").included]).toEqual(["setup.st"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("gst missing.st\n").unacquired.length).toBe(1);
    expect(run("gst https://example.com/setup.st\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("gst --version\n").unacquired).toEqual([]);
    expect(run("gst --help\n").unacquired).toEqual([]);
  });
});
