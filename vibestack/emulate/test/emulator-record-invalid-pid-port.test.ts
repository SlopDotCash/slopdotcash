import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readProcessRecord } from "../runtime.ts";

function recordFile(patch: Record<string, unknown>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibe-emulator-record-"));
  const file = path.join(root, "svc.json");
  fs.writeFileSync(file, JSON.stringify({
    service: "svc", pid: 123, startCommand: "run", baseUrlEnv: "SVC_URL",
    port: 5173, logFile: "svc.log", startedAt: "2026-12-16T00:00:00.000Z", ...patch,
  }));
  return file;
}

describe("readProcessRecord", () => {
  it("keeps a well-formed record", () => {
    expect(readProcessRecord(recordFile({}))?.pid).toBe(123);
    expect(readProcessRecord(recordFile({ port: undefined }))?.port).toBeUndefined();
  });
  it("refuses a record with an invalid pid or port", () => {
    for (const patch of [{ pid: 0 }, { pid: -1 }, { pid: 1.5 }, { port: 0 }, { port: 65536 }, { port: 1.5 }]) {
      expect(readProcessRecord(recordFile(patch))).toBeUndefined();
    }
  });
});
