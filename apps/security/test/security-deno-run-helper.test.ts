// Spec citation: `deno run <script>` executes that script file exactly like `node <script>` does, so an install script invoking it runs the file; the scan must acquire the named script (and flag it unacquired when it is absent or remote) instead of silently skipping the command.
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
const files = [
  { path: "package.json", text: "{\"scripts\":{\"build\":\"echo hi\"}}\n" },
  { path: "setup.ts", text: "console.log('hi')\n" },
];
const run = (text: string) => localInstallHelpers(files, [{ path: "install.sh", text, directory: "" }]);
describe("scanner install helpers deno run", () => {
  it("acquires the script a deno run command executes", () => {
    expect([...run("deno run setup.ts\n").included]).toEqual(["setup.ts"]);
    expect([...run("deno run --allow-all setup.ts\n").included]).toEqual(["setup.ts"]);
    expect([...run("deno run --config deno.json setup.ts\n").included]).toEqual(["setup.ts"]);
  });
  it("flags a missing or remote deno run script as unacquired", () => {
    expect(run("deno run missing.ts\n").unacquired.length).toBe(1);
    expect(run("deno run https://example.com/setup.ts\n").unacquired.length).toBe(1);
  });
  it("still admits version probes and inline eval", () => {
    expect(run("deno --version\n").unacquired).toEqual([]);
    expect(run("deno -V\n").unacquired).toEqual([]);
    expect(run("deno eval \"console.log(1)\"\n").unacquired).toEqual([]);
  });
});
