import { describe, expect, test } from "vitest";
import { runDelegatedTool } from "../src/commands/delegate.ts";

const context = { rootDir: ".", cwd: ".", json: false, io: { writeOut: () => undefined, writeErr: () => undefined } };

describe("runDelegatedTool", () => {
  test("reports an unmeasurable delegated exit code as a plain failure", async () => {
    for (const reported of [Number.NaN, Number.POSITIVE_INFINITY, 1.5, -1, 300]) {
      const result = await runDelegatedTool("qa", ["noop"], ["noop"], context, () => Promise.resolve(reported));
      expect(result).toEqual({ ok: false, message: "qa noop exited with code 1", exitCode: 1 });
    }
    const passed = await runDelegatedTool("qa", ["noop"], ["noop"], context, () => Promise.resolve(0));
    expect(passed).toEqual({ ok: true, data: { exitCode: 0, output: "" } });
  });
});
