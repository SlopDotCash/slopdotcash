import { describe, expect, it, vi } from "vitest";
import { createRunnerCancellation } from "./runner-cancellation.mjs";

describe("runner cancellation signals", () => {
  it("a second signal hands the process back to the default action", () => {
    const kill = vi.spyOn(process, "kill").mockImplementation(() => true);
    const runner = createRunnerCancellation();
    try {
      process.emit("SIGINT");
      expect(runner.signal.aborted).toBe(true);
      expect(runner.exitCode).toBe(130);
      expect(kill).not.toHaveBeenCalled();
      process.emit("SIGINT");
      expect(kill).toHaveBeenCalledWith(process.pid, "SIGINT");
    } finally {
      runner.dispose();
      kill.mockRestore();
    }
  });
});
