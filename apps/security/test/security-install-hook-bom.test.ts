import { describe, expect, it } from "vitest";
import { installHookCommands } from "../src/scanner/inspect/rules.ts";
describe("install hook bom", () => {
  it("install hooks in a package file with a byte order mark are still read", () => {
    const text = "\uFEFF{\"scripts\":{\"postinstall\":\"node setup.js\"}}";
    expect(installHookCommands("package.json", text)).toEqual(["node setup.js"]);
    expect(installHookCommands("package.json", "{\"scripts\":{}}")).toEqual([]);
  });
});
