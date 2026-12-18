import { describe, expect, it, vi } from "vitest";

vi.mock("../gen/projects.ts", () => ({
  parseEvent: () => undefined, parseState: () => undefined,
}));
vi.mock("../gen/tracker.ts", () => ({
  isMember: () => false,
  parseSender: (name: unknown) => (name === "sheet" ? "sheet" : undefined),
  parseState: () => undefined,
}));

import { authenticateDashboardSender } from "../deploy/lib.ts";

describe("authenticateDashboardSender", () => {
  it("reports a sender token no Bearer header can carry as misconfigured", async () => {
    const result = await authenticateDashboardSender(JSON.stringify({ "a b": "sheet" }), "Bearer a");
    expect(result).toMatchObject({ ok: false, status: 500 });
  });
  it("still accepts a plain token", async () => {
    const result = await authenticateDashboardSender(JSON.stringify({ abc: "sheet" }), "Bearer abc");
    expect(result).toEqual({ ok: true, by: "sheet" });
  });
});
