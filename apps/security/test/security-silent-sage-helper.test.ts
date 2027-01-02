// Spec citation: SageMath (`sage <file>` runs the named .sage script) executes the named file, exactly like `python <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.sage", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent sage", () => {
  it("acquires the script sage runs", () => {
    expect([...run("sage setup.sage\n").included]).toEqual(["setup.sage"]);
    expect([...run("sage --nodotsage setup.sage\n").included]).toEqual(["setup.sage"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("sage missing.sage\n").unacquired.length).toBe(1);
    expect(run("sage https://example.com/setup.sage\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("sage --version\n").unacquired).toEqual([]);
    expect(run("sage --help\n").unacquired).toEqual([]);
  });
});
