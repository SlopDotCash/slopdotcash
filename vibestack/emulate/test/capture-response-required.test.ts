import { describe, expect, it } from "vitest";
import { validateCapturedExchange } from "../verify.ts";

const valid = {
  version: 1,
  capturedAt: "2026-12-17T00:00:00.000Z",
  request: { method: "GET", url: "http://localhost/items", headers: { accept: "application/json" } },
  response: { status: 200, contentType: "application/json", headers: { "content-type": "application/json" }, body: { ok: true } },
  shape: { status: 200, contentType: "application/json", body: { kind: "object", fields: { ok: { kind: "boolean" } } } },
};

describe("validateCapturedExchange response validation", () => {
  it("accepts a complete capture", () => {
    expect(validateCapturedExchange(valid).response.status).toBe(200);
  });
  it("rejects a capture with no response", () => {
    const { response: _response, ...rest } = valid;
    expect(() => validateCapturedExchange(rest)).toThrow(/response/);
  });
  it("rejects malformed response and header fields", () => {
    expect(() => validateCapturedExchange({ ...valid, response: { ...valid.response, status: "200" } })).toThrow(/response\.status/);
    expect(() => validateCapturedExchange({ ...valid, response: { ...valid.response, headers: { "x-count": 1 } } })).toThrow(/response\.headers/);
    expect(() => validateCapturedExchange({ ...valid, request: { ...valid.request, headers: [] } })).toThrow(/request\.headers/);
    expect(() => validateCapturedExchange({ ...valid, capturedAt: "" })).toThrow(/capturedAt/);
  });
});
