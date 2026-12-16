import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { sshOptions } from "../ssh.ts";

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("sshOptions", () => {
  it("quotes ControlPath so a home directory with a space stays one value", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "vs ssh home "));
    tempDirs.push(home);
    const previous = process.env.HOME;
    process.env.HOME = home;
    try {
      const options = sshOptions({ host: "box.example", port: null, user: "me", identityFile: null, hostKeyAlias: null, knownHostsFile: null });
      const controlPath = options.find((option) => option.startsWith("ControlPath="));
      expect(controlPath).toBe(`ControlPath="${path.join(home, ".cache", "vibestack", "cm", "%C")}"`);
    } finally {
      if (previous === undefined) delete process.env.HOME;
      else process.env.HOME = previous;
    }
  });
});
