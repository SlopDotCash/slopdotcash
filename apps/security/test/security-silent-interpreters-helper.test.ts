// Spec citation: Rscript, julia, pwsh/powershell, cscript/wscript, osascript, tclsh, escript, dart, go run and zig run each execute the named script file exactly like `node <script>` does, so an install script invoking one runs that file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.R", text: "cat('hi')\n" },
  { path: "setup.jl", text: "println(1)\n" },
  { path: "setup.ps1", text: "Write-Host hi\n" },
  { path: "setup.vbs", text: "WScript.Echo 1\n" },
  { path: "setup.applescript", text: "display dialog 1\n" },
  { path: "setup.tcl", text: "puts hi\n" },
  { path: "setup.escript", text: "main(_) -> ok.\n" },
  { path: "setup.dart", text: "void main() {}\n" },
  { path: "setup.go", text: "package main\n" },
  { path: "setup.zig", text: "pub fn main() void {}\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers silent interpreters", () => {
  it("acquires the script each interpreter executes", () => {
    expect([...run("Rscript setup.R\n").included]).toEqual(["setup.R"]);
    expect([...run("Rscript --vanilla setup.R\n").included]).toEqual(["setup.R"]);
    expect([...run("julia setup.jl\n").included]).toEqual(["setup.jl"]);
    expect([...run("julia --project=. setup.jl\n").included]).toEqual(["setup.jl"]);
    expect([...run("pwsh -File setup.ps1\n").included]).toEqual(["setup.ps1"]);
    expect([...run("pwsh setup.ps1\n").included]).toEqual(["setup.ps1"]);
    expect([...run("cscript //nologo setup.vbs\n").included]).toEqual(["setup.vbs"]);
    expect([...run("osascript setup.applescript\n").included]).toEqual(["setup.applescript"]);
    expect([...run("osascript -l JavaScript setup.applescript\n").included]).toEqual(["setup.applescript"]);
    expect([...run("tclsh setup.tcl\n").included]).toEqual(["setup.tcl"]);
    expect([...run("escript setup.escript\n").included]).toEqual(["setup.escript"]);
    expect([...run("dart run setup.dart\n").included]).toEqual(["setup.dart"]);
    expect([...run("dart setup.dart\n").included]).toEqual(["setup.dart"]);
    expect([...run("go run setup.go\n").included]).toEqual(["setup.go"]);
    expect([...run("zig run setup.zig\n").included]).toEqual(["setup.zig"]);
  });
  it("flags a missing or remote script as unacquired", () => {
    expect(run("Rscript missing.R\n").unacquired.length).toBe(1);
    expect(run("julia missing.jl\n").unacquired.length).toBe(1);
    expect(run("pwsh -File missing.ps1\n").unacquired.length).toBe(1);
    expect(run("dart run missing.dart\n").unacquired.length).toBe(1);
    expect(run("go run missing.go\n").unacquired.length).toBe(1);
    expect(run("zig run missing.zig\n").unacquired.length).toBe(1);
    expect(run("go run .\n").unacquired.length).toBe(1);
  });
  it("still admits version probes and inline code", () => {
    expect(run("Rscript --version\n").unacquired).toEqual([]);
    expect(run("julia --version\n").unacquired).toEqual([]);
    expect(run("pwsh -Version\n").unacquired).toEqual([]);
    expect(run("Rscript -e 'x'\n").unacquired).toEqual([]);
    expect(run("julia -e 'x'\n").unacquired).toEqual([]);
    expect(run("osascript -e 'x'\n").unacquired).toEqual([]);
    expect(run("pwsh -Command x\n").unacquired).toEqual([]);
    expect(run("dart --version\n").unacquired).toEqual([]);
    expect(run("go version\n").unacquired).toEqual([]);
    expect(run("zig version\n").unacquired).toEqual([]);
  });
});
