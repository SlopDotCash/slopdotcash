// Spec citation: lua/luajit, tsx and ts-node execute a script file exactly like node/python do, so an install script invoking one runs that file; the scan must acquire the named script (and flag it unacquired when it is absent) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.lua", text: "print('hi')\n" },
  { path: "setup.ts", text: "console.log('hi')\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers lua/tsx/ts-node interpreters", () => {
  it("acquires the script a lua, luajit, tsx or ts-node command runs", () => {
    expect([...run("lua setup.lua\n").included]).toEqual(["setup.lua"]);
    expect([...run("luajit setup.lua\n").included]).toEqual(["setup.lua"]);
    expect([...run("tsx setup.ts\n").included]).toEqual(["setup.ts"]);
    expect([...run("ts-node setup.ts\n").included]).toEqual(["setup.ts"]);
  });
  it("flags a missing lua/tsx/ts-node script as unacquired", () => {
    for (const cmd of ["lua missing.lua\n", "tsx missing.ts\n", "ts-node missing.ts\n"])
      expect(run(cmd).unacquired.length).toBe(1);
  });
  it("still admits version probes", () => {
    expect(run("lua -v\n").unacquired).toEqual([]);
    expect(run("tsx --version\n").unacquired).toEqual([]);
    expect(run("ts-node -v\n").unacquired).toEqual([]);
  });
});
