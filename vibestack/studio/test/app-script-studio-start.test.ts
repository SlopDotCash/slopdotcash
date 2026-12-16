import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appScript } from "../../util.ts";

const rootWith = (scripts: Record<string, string>) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "app-script-"));
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ scripts }));
  return root;
};

describe("appScript", () => {
  it("does not take a start script that runs Studio for the app", () => {
    expect(appScript(rootWith({ start: "spec studio", dev: "vite" }))).toBe("dev");
    expect(appScript(rootWith({ start: "spec studio" }))).toBeUndefined();
    expect(appScript(rootWith({ start: "node server.js", dev: "spec studio" }))).toBe("start");
    expect(appScript(rootWith({ dev: "vite" }))).toBe("dev");
  });
});
