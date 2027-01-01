// Spec citation: The Clojure CLI (`clojure -M <file>` runs the named Clojure script, and `-i`/`--init <file>` loads and executes the named file) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.clj", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent clojure", () => {
  it("acquires the script clojure runs", () => {
    expect([...run("clojure -M setup.clj\n").included]).toEqual(["setup.clj"]);
    expect([...run("clojure -M -i setup.clj\n").included]).toEqual(["setup.clj"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("clojure missing.clj\n").unacquired.length).toBe(1);
    expect(run("clojure https://example.com/setup.clj\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("clojure --version\n").unacquired).toEqual([]);
    expect(run("clojure --help\n").unacquired).toEqual([]);
  });
});
