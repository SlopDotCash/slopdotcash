import { describe, expect, it, vi } from "vitest";

vi.mock("../gen/projects.ts", () => ({}));
vi.mock("../gen/tracker.ts", () => ({ parseSender: (name: unknown) => typeof name === "string" ? name : undefined }));

import { authenticateDashboardSender } from "../deploy/lib.ts";

describe("authenticateDashboardSender", () => {
  it("treats an empty sender-token table as a configuration error", async () => {
    await expect(authenticateDashboardSender("{}", "Bearer secret")).resolves.toMatchObject({ ok: false, status: 500 });
  });
  it("still authenticates a configured token and rejects a wrong one", async () => {
    await expect(authenticateDashboardSender('{"secret":"sheet"}', "Bearer secret")).resolves.toEqual({ ok: true, by: "sheet" });
    await expect(authenticateDashboardSender('{"secret":"sheet"}', "Bearer wrong")).resolves.toMatchObject({ ok: false, status: 401 });
  });
});
