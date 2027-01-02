// Spec citation: elixir (`elixir <file>` runs the named Elixir script) executes the named file, exactly like `sh <script>` does, executes the named file, so an install script invoking it runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.exs", text: "echo hi\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent elixir", () => {
  it("acquires the script elixir runs", () => {
    expect([...run("elixir setup.exs\n").included]).toEqual(["setup.exs"]);
    expect([...run("elixir --no-halt setup.exs\n").included]).toEqual(["setup.exs"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("elixir missing.exs\n").unacquired.length).toBe(1);
    expect(run("elixir https://example.com/setup.exs\n").unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("elixir --version\n").unacquired).toEqual([]);
    expect(run("elixir --help\n").unacquired).toEqual([]);
  });
});
