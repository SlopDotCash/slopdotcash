import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    constructor(ctx: unknown) { this.ctx = ctx; }
  },
}));
vi.mock("../gen/index.ts", () => ({
  enabled: () => true,
  initial: { status: "Placed" },
  parseEvent: (value: unknown) => value,
  step: (state: unknown) => state,
}));
vi.mock("../src/ledger.ts", () => ({
  balance: () => 0,
  replay: () => ({ status: "Placed" }),
}));

import { OrderBookDO } from "../deploy/worker.ts";

describe("smoke order alarm", () => {
  it("does not fail dispatch when setting the purge alarm fails after the event persisted", async () => {
    const inserted: string[] = [];
    const ctx = {
      id: { name: "smoke-1" },
      storage: {
        kv: { get: () => undefined, put: () => undefined, delete: () => undefined },
        sql: {
          exec: (query: string) => {
            if (query.includes("INSERT")) inserted.push(query);
            return { toArray: () => [{ name: "order_events" }] };
          },
        },
        setAlarm: () => Promise.reject(new Error("alarm unavailable")),
      },
    };
    const book = new OrderBookDO(ctx as never, {} as never);
    const result = await book.dispatch("smoke-1", { type: "Place" } as never, "customer" as never);
    expect(inserted).toHaveLength(1);
    expect(result.ok).toBe(true);
  });
});
