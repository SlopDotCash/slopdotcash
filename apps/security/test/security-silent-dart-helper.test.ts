// Spec citation: Dart (`dart <file>` runs the named .dart script) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.dart", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent dart", () => {
  it("acquires the script dart runs", () => {
    expect([...run("dart setup.dart\n").included]).toEqual(["setup.dart"]);
    expect([...run("dart --enable-asserts setup.dart\n").included]).toEqual(["setup.dart"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("dart missing.dart\n").unacquired.length).toBe(1);
    expect(run("dart https://example.com/setup.dart\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("dart --version\n").unacquired).toEqual([]);
    expect(run("dart --help\n").unacquired).toEqual([]);
  });
});
