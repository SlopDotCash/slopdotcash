import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { provisionDigest } from "../adopt.ts";
describe("provisionDigest", () => {
  it("does not depend on tool order or duplicates", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "provision-"));
    try {
      const write = (name: string, tools: string[]) => {
        const file = path.join(root, name);
        fs.writeFileSync(file, JSON.stringify({ commands: "install", tools }));
        return provisionDigest(file);
      };
      expect(write("a.json", ["node /opt/node", "uv /opt/uv"])).toBe(write("b.json", ["uv /opt/uv", "node /opt/node", "uv /opt/uv"]));
      expect(write("c.json", ["node /opt/node"])).not.toBe(write("d.json", ["node /opt/other"]));
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
