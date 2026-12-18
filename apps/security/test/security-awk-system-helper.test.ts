
import { describe, expect, it } from "vitest";
import { localInstallHelpers } from "../src/scanner/inspect/helpers.ts";
describe("awk system helper", () => {
  it("an awk program shelling out is not silently non-executing", () => {
    const files = [
      { path: "package.json", text: "{}" },
      { path: "helper.js", text: "console.log(1)" },
    ];
    const run = (text: string) => localInstallHelpers(files, [{ path: "package.json#scripts.postinstall", text, directory: "" }]);
    expect(run("awk 'BEGIN{system(\"node helper.js\")}'").unacquired.length).toBeGreaterThan(0);
    expect(run("awk '{print $1}'").unacquired).toEqual([]);
  });
});
