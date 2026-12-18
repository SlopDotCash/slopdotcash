import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    constructor(ctx: unknown) { this.ctx = ctx; }
  },
}));
vi.mock("../gen/projects.ts", () => ({
  initial: {}, parseEvent: () => undefined, enabled: () => false, step: (s: unknown) => s,
}));
vi.mock("../gen/tracker.ts", () => ({
  initial: {}, parseEvent: () => undefined, enabled: () => false, step: (s: unknown) => s,
}));
vi.mock("../deploy/lib.ts", () => ({
  CorruptStateError: class extends Error {},
  MAX_BODY_BYTES: 16384,
  SAFE_ROOM: /^[a-zA-Z0-9._-]{1,64}$/,
  authenticateDashboardSender: async () => ({ ok: false, status: 401, error: "no" }),
  authorizeProjectsEvent: () => undefined,
  authorizeTrackerEvent: () => undefined,
  isJsonContentType: () => true,
  isRecord: (v: unknown) => typeof v === "object" && v !== null && !Array.isArray(v),
  parseLegacyDashboardStrict: () => ({}),
  parseProjectsSqlStrict: () => undefined,
  parseTrackerSqlStrict: () => undefined,
}));

import { TrackerDO } from "../deploy/worker.ts";

const makeDo = (alarms: number[]) => new TrackerDO({
  storage: {
    sql: { exec: () => ({ toArray: () => [] }) },
    kv: { get: () => undefined, delete: () => undefined },
    transactionSync: (fn: () => void) => fn(),
    setAlarm: async (at: number) => { alarms.push(at); },
    deleteAll: async () => undefined,
  },
} as never, {} as never);

describe("dashboard smoke room alarm", () => {
  it("arms the purge alarm even when the event is rejected", async () => {
    const alarms: number[] = [];
    const result = await makeDo(alarms).applyEvent("smoke-x", { target: "bogus" }, "ana");
    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(alarms).toHaveLength(1);
  });
  it("does not arm an alarm for a normal room", async () => {
    const alarms: number[] = [];
    await makeDo(alarms).applyEvent("room-x", { target: "bogus" }, "ana");
    expect(alarms).toHaveLength(0);
  });
});
