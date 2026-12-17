import { describe, expect, it, vi } from "vitest";

vi.mock("../gen/tracker.ts", () => ({ parseSender: (name: unknown) => name }));
vi.mock("../gen/projects.ts", () => ({}));

import { authenticateDashboardSender } from "../deploy/lib.ts";

describe("dashboard Bearer spacing", () => {
  it("accepts extra spaces after the scheme", async () => {
    const tokens = JSON.stringify({ tok: "alice" });
    await expect(authenticateDashboardSender(tokens, "Bearer  tok")).resolves.toEqual({ ok: true, by: "alice" });
    await expect(authenticateDashboardSender(tokens, "Bearer tok")).resolves.toEqual({ ok: true, by: "alice" });
    await expect(authenticateDashboardSender(tokens, "Bearer  wrong")).resolves.toMatchObject({ ok: false, status: 401 });
  });
});
