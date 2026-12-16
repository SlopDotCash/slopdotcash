import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { hostedVerify } from "../../chromium.ts";

describe("hostedVerify", () => {
  it("PLAYWRIGHT_BROWSERS_PATH=0 still allows hosted Chromium setup", () => {
    if (process.platform !== "linux") return;
    const workspace = fileURLToPath(new URL("../../../", import.meta.url)).replace(/\/$/, "");
    const saved = { ...process.env };
    try {
      process.env.GITHUB_ACTIONS = "true";
      process.env.GITHUB_WORKSPACE = workspace;
      delete process.env.GITHUB_REPOSITORY;
      delete process.env.GITHUB_WORKFLOW_REF;
      process.env.GITHUB_RUN_ID = "123";
      process.env.GITHUB_RUN_ATTEMPT = "1";
      process.env.PLAYWRIGHT_BROWSERS_PATH = "0";
      expect(hostedVerify()?.directory).toBe(path.join(workspace, ".cache", "hosted-chromium-123-1"));
      process.env.PLAYWRIGHT_BROWSERS_PATH = "relative/browsers";
      expect(hostedVerify()).toBeUndefined();
    } finally {
      process.env = saved;
    }
  });
});
