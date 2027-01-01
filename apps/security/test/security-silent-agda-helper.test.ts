// Spec citation: Agda (`agda`) loads and typechecks the positional file argument, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.agda", text: "module setup where\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent agda", () => {
  it("acquires the script agda loads", () => {
    expect([...run("agda setup.agda\n").included]).toEqual(["setup.agda"]);
    expect([...run("agda --safe setup.agda\n").included]).toEqual(["setup.agda"]);
    expect([...run("agda -i . setup.agda\n").included]).toEqual(["setup.agda"]);
    expect([...run("agda --library standard-library setup.agda\n").included]).toEqual(["setup.agda"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("agda missing.agda\n").unacquired.length).toBe(1);
    expect(run("agda https://example.com/setup.agda\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("agda --version\n").unacquired).toEqual([]);
    expect(run("agda --help\n").unacquired).toEqual([]);
  });
});
