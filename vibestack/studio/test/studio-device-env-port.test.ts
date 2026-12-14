// spec: vibestack/studio/spec/index.md, "Story: Preview the app"
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { candidatePortsFor } from "../src/device.ts";

function configured(dev: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-env-port-"));
  fs.writeFileSync(path.join(dir, "Cargo.toml"), '[package]\nname = "game"\n');
  fs.writeFileSync(path.join(dir, "vibestack.json"), JSON.stringify({ studio: { dev } }));
  return dir;
}

describe("candidatePortsFor", () => {
  it("probes the port a dev command sets through PORT", () => {
    expect(candidatePortsFor(configured("PORT=4123 cargo run"))).toEqual([4123]);
    expect(candidatePortsFor(configured('env HOST=127.0.0.1 PORT="4123" cargo run'))).toEqual([4123]);
    expect(candidatePortsFor(configured("export PORT=4123 && cargo run"))).toEqual([4123]);
  });

  it("probes the last PORT assignment and lets a flag win", () => {
    expect(candidatePortsFor(configured("PORT=1111 PORT=2222 cargo run"))).toEqual([2222]);
    expect(candidatePortsFor(configured("env PORT=1111 PORT=2222 cargo run"))).toEqual([2222]);
    expect(candidatePortsFor(configured("export PORT=1111 && PORT=2222 cargo run"))).toEqual([2222]);
    expect(candidatePortsFor(configured("PORT=1111 PORT=abc cargo run"))).toEqual([3000, 8080]);
    expect(candidatePortsFor(configured("PORT=1111 cargo run -- serve --port 2222"))).toEqual([2222]);
  });

  it("keeps flag ports and ignores a fractional port", () => {
    expect(candidatePortsFor(configured("cargo run -- serve --port 4123"))).toEqual([4123]);
    expect(candidatePortsFor(configured("PORT=4123.5 cargo run"))).toEqual([3000, 8080]);
    expect(candidatePortsFor(configured("cargo run -- serve --port 4123.5"))).toEqual([3000, 8080]);
  });
});
