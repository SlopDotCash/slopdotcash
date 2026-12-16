import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { dirHasVite } from "../src/device.ts";

const withDev = (dev: string) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vitest-dev-"));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts: { dev } }));
  return dir;
};

describe("dirHasVite", () => {
  it("does not count a vitest dev script as vite", () => {
    expect(dirHasVite(withDev("vitest"))).toBe(false);
    expect(dirHasVite(withDev("vite-node src/main.ts"))).toBe(false);
  });
  it("still counts a vite dev script", () => {
    expect(dirHasVite(withDev("vite --host"))).toBe(true);
    expect(dirHasVite(withDev("pnpm exec vite"))).toBe(true);
  });
});
