import { describe, expect, it } from "vitest";
import { validateProbeResponse } from "../../alchemy.ts";

describe("validateProbeResponse", () => {
  it("reads the commit SHA from a +json response", () => {
    const check = { path: "/", expectedCommitSha: "abcdef123456" };
    const body = JSON.stringify({ commitSha: "abcdef123456" });
    expect(validateProbeResponse(check, "GET", 200, new Headers({ "content-type": "application/vnd.api+json; charset=utf-8" }), body, undefined)).toBeUndefined();
    expect(validateProbeResponse(check, "GET", 200, new Headers({ "content-type": "application/json; charset=utf-8" }), body, undefined)).toBeUndefined();
    expect(validateProbeResponse(check, "GET", 200, new Headers({ "content-type": "text/plain" }), body, undefined)).toContain("expected commit SHA");
    expect(validateProbeResponse(check, "GET", 200, new Headers({ "content-type": "application/jsonx" }), body, undefined)).toContain("expected commit SHA");
  });
});
