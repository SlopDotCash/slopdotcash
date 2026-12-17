import { describe, expect, it, vi } from "vitest";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    constructor(ctx: unknown) { this.ctx = ctx; }
  },
}));
vi.mock("../gen/assistant.ts", () => ({}));
vi.mock("../deploy/lib.ts", () => ({
  CorruptStateError: class extends Error {},
  MAX_BODY_BYTES: 16384,
  SAFE_SESSION: /^[a-zA-Z0-9._-]{1,64}$/,
  authenticateAssistantSender: async () => ({ ok: false, status: 401, error: "no" }),
  isJsonContentType: () => true,
  loadAssistantColdStateStrict: () => undefined,
  redactEffect: (x: unknown) => x,
  toPublicState: (x: unknown) => x,
  validateHearPayload: () => ({ ok: false, status: 400, error: "no" }),
}));

import { AssistantDO } from "../deploy/worker.ts";

describe("smoke assistant purge", () => {
  it("cancels the pending alarm so a recreated session is not wiped", async () => {
    const calls: string[] = [];
    const ctx = { storage: {
      deleteAlarm: async () => { calls.push("deleteAlarm"); },
      deleteAll: async () => { calls.push("deleteAll"); },
    } };
    const assistant = new AssistantDO(ctx as never, {} as never);
    await assistant.purgeSmoke();
    expect(calls).toEqual(["deleteAlarm", "deleteAll"]);
  });
});
