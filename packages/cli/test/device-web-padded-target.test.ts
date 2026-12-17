import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { planWebDevice } from "../../../vibestack/device-web.ts";

describe("device-web padded --target", () => {
  test("passes adb the exact serial a padded --target names, and the trimmed simulator to simctl", () => {
    const appDir = fs.mkdtempSync(path.join(os.tmpdir(), "slop-device-web-target-"));
    try {
      const android = planWebDevice({
        appDir,
        platform: "android",
        target: "  emulator-5554  ",
        reused: true,
        adbBin: "adb",
      });
      expect(android.launcherSteps.length).toBe(2);
      for (const step of android.launcherSteps) {
        expect(step.args.slice(0, 2)).toEqual(["-s", "emulator-5554"]);
      }

      const ios = planWebDevice({
        appDir,
        platform: "ios",
        target: "  booted  ",
        reused: true,
        runtimePlatform: "darwin",
      });
      expect(ios.launcherSteps[0]?.args).toEqual(["simctl", "bootstatus", "booted", "-b"]);
      expect(ios.launcherSteps[2]?.args[2]).toBe("booted");

      const blank = planWebDevice({
        appDir,
        platform: "android",
        target: "   ",
        reused: true,
        adbBin: "adb",
      });
      for (const step of blank.launcherSteps) {
        expect(step.args[0]).not.toBe("-s");
      }
    } finally {
      fs.rmSync(appDir, { recursive: true, force: true });
    }
  });
});
