// Spec citation: kotlin (`kotlin <file>` runs the named Kotlin script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.main.kts", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent kotlin", () => {
  it("acquires the script kotlin runs", () => {
    expect([...run("kotlin setup.main.kts\n").included]).toEqual(["setup.main.kts"]);
    expect([...run("kotlin -J-Xmx512m setup.main.kts\n").included]).toEqual(["setup.main.kts"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("kotlin missing.main.kts\n").unacquired.length).toBe(1);
    expect(run("kotlin https://example.com/setup.main.kts\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("kotlin -version\n").unacquired).toEqual([]);
    expect(run("kotlin -help\n").unacquired).toEqual([]);
  });
});
