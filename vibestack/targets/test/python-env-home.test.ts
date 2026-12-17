import { describe, expect, it } from "vitest";
import { buildPythonEnv } from "../python.ts";
describe("buildPythonEnv", () => {
  it("drops an inherited PYTHONHOME and VIRTUAL_ENV", () => {
    const before = { home: process.env.PYTHONHOME, venv: process.env.VIRTUAL_ENV };
    process.env.PYTHONHOME = "/opt/other-python";
    process.env.VIRTUAL_ENV = "/elsewhere/.venv";
    try {
      const env = buildPythonEnv("/owner");
      expect(env.PYTHONHOME).toBeUndefined();
      expect(env.VIRTUAL_ENV).toBeUndefined();
      expect(buildPythonEnv("/owner", { PYTHONHOME: "/chosen" }).PYTHONHOME).toBe("/chosen");
    } finally {
      if (before.home === undefined) delete process.env.PYTHONHOME; else process.env.PYTHONHOME = before.home;
      if (before.venv === undefined) delete process.env.VIRTUAL_ENV; else process.env.VIRTUAL_ENV = before.venv;
    }
  });
});
