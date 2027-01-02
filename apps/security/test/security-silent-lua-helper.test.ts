// Spec citation: Lua (`lua <file>` runs the named .lua script) executes the named file, exactly like `node <script>` does, executes the named file, exactly like `node <script>` does, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.lua", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent lua", () => {
  it("acquires the script lua runs", () => {
    expect([...run("lua setup.lua\n").included]).toEqual(["setup.lua"]);
    expect([...run("lua -i setup.lua\n").included]).toEqual(["setup.lua"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("lua missing.lua\n").unacquired.length).toBe(1);
    expect(run("lua https://example.com/setup.lua\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("lua -v\n").unacquired).toEqual([]);
    expect(run("lua --help\n").unacquired).toEqual([]);
  });
});
