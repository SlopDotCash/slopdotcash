import { describe, expect, it } from "vitest";
import { emulatorRecordMatchesEntry } from "../runtime.ts";

const entry = {
  service: "api", kind: "http", provider: "vibestack-custom", baseUrlEnv: "API_URL",
  files: [], status: "verified", contractHash: "x", verifiedAt: "2026-01-01T00:00:00Z",
  startCommand: "node server.js", port: 4100, healthPath: "/health",
} as never;
const record = {
  service: "api", pid: 123, startCommand: "node server.js", baseUrlEnv: "API_URL",
  port: 4100, healthPath: "/health", url: "http://127.0.0.1:4100",
  logFile: "api.log", startedAt: "2026-01-01T00:00:00Z",
};

describe("emulatorRecordMatchesEntry", () => {
  it("accepts the same manifest entry", () => {
    expect(emulatorRecordMatchesEntry(record, entry)).toBe(true);
  });
  it("rejects changed command, port, health path, and kind", () => {
    expect(emulatorRecordMatchesEntry(record, { ...(entry as object), startCommand: "node other.js" } as never)).toBe(false);
    expect(emulatorRecordMatchesEntry(record, { ...(entry as object), port: 4200 } as never)).toBe(false);
    expect(emulatorRecordMatchesEntry(record, { ...(entry as object), healthPath: "/ready" } as never)).toBe(false);
    expect(emulatorRecordMatchesEntry(record, { ...(entry as object), kind: "ws" } as never)).toBe(false);
  });
});
