import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { candidatePortsFor } from "../src/device.ts";

const dirs: string[] = [];
function project(dev: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-device-ports-"));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "web", scripts: { dev } }));
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("candidatePortsFor dev script detection", () => {
  it("does not probe the Vite ports for a dev script that runs Vitest", () => {
    expect(candidatePortsFor(project("vitest run"))).toEqual([3000, 8080]);
    expect(candidatePortsFor(project("vite-node server.ts"))).toEqual([3000, 8080]);
  });

  it("still probes the Vite ports for a Vite dev script", () => {
    expect(candidatePortsFor(project("vite --host"))).toEqual([5173, 5174, 5175, 5176, 5177, 5178, 5179, 5180]);
    expect(candidatePortsFor(project("npx vite"))).toEqual([5173, 5174, 5175, 5176, 5177, 5178, 5179, 5180]);
    expect(candidatePortsFor(project('concurrently "vite" "node server.js"'))).toEqual([5173, 5174, 5175, 5176, 5177, 5178, 5179, 5180]);
    expect(candidatePortsFor(project("vite; echo done"))).toEqual([5173, 5174, 5175, 5176, 5177, 5178, 5179, 5180]);
    expect(candidatePortsFor(project("(vite)"))).toEqual([5173, 5174, 5175, 5176, 5177, 5178, 5179, 5180]);
  });
});
