import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { epitaph } from "../job.ts";

describe("epitaph run id", () => {
  it("reads only inside the stopped directory", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-epitaph-"));
    const previous = process.env.HOME;
    try {
      fs.mkdirSync(path.join(home, ".vibestack/stopped"), { recursive: true });
      fs.writeFileSync(path.join(home, ".vibestack/stopped/run1"), "stopped: orphaned");
      fs.writeFileSync(path.join(home, "secret"), "not an epitaph");
      process.env.HOME = home;
      expect(epitaph("run1")).toBe("stopped: orphaned");
      expect(epitaph("../../secret")).toBeNull();
      expect(epitaph("..")).toBeNull();
      expect(epitaph("missing")).toBeNull();
    } finally {
      if (previous === undefined) delete process.env.HOME;
      else process.env.HOME = previous;
      fs.rmSync(home, { recursive: true, force: true });
    }
  });
});
