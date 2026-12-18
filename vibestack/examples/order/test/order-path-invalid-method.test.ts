import { describe, expect, it, vi } from "vitest";

vi.mock("../gen/index.ts", () => ({
  instances: {
    Endpoint: [
      { path: "/api/orders/:id", method: "Get" },
      { path: "/api/orders/:id/addItem", method: "Post" },
    ],
  },
  parseEvent: () => undefined,
  parseSender: () => undefined,
}));

import { parseOrderPath } from "../deploy/lib.ts";

describe("parseOrderPath", () => {
  it("answers other-method for an invalid id when the method matches no endpoint", () => {
    expect(parseOrderPath("DELETE", "/api/orders/bad%20id/addItem")).toEqual({ kind: "other method", allowed: ["POST"] });
  });
  it("still answers invalid when the method matches", () => {
    expect(parseOrderPath("POST", "/api/orders/bad%20id/addItem")).toEqual({ kind: "invalid" });
  });
  it("still routes a valid id", () => {
    expect(parseOrderPath("POST", "/api/orders/abc/addItem")).toMatchObject({ kind: "ok", id: "abc" });
  });
});
