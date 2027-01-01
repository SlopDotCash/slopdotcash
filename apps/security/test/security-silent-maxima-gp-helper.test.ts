// Spec citation: Maxima executes the file named by `-b`/`--batch <file>` (or `--batch=<file>`) and PARI/gp executes each positional file argument, exactly like `node <script>` does, so an install script invoking one runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.mac", text: "print(1);\n" },
  { path: "setup.gp", text: "print(1)\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent maxima gp", () => {
  it("acquires the script each interpreter executes", () => {
    expect([...run("maxima -b setup.mac\n").included]).toEqual(["setup.mac"]);
    expect([...run("maxima --batch setup.mac\n").included]).toEqual(["setup.mac"]);
    expect([...run("maxima --very-quiet --batch=setup.mac\n").included]).toEqual(["setup.mac"]);
    expect([...run("gp setup.gp\n").included]).toEqual(["setup.gp"]);
    expect([...run("gp -q setup.gp\n").included]).toEqual(["setup.gp"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("maxima -b missing.mac\n").unacquired.length).toBe(1);
    expect(run("maxima --batch=missing.mac\n").unacquired.length).toBe(1);
    expect(run("gp missing.gp\n").unacquired.length).toBe(1);
    expect(run("gp -q missing.gp\n").unacquired.length).toBe(1);
  });
  it("still admits version probes and inline code", () => {
    expect(run("maxima --version\n").unacquired).toEqual([]);
    expect(run("maxima -r 'print(1);'\n").unacquired).toEqual([]);
    expect(run("gp --help\n").unacquired).toEqual([]);
  });
});
