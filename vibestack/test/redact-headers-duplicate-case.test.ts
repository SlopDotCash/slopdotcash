import { describe, expect, it } from "vitest";
import { redactHeaders, REDACTED } from "../redact.ts";

describe("redactHeaders duplicate case variants", () => {
  it("keeps both values of a header written in two cases", () => {
    expect(redactHeaders({ "X-Custom": "a", "x-custom": "b" })).toEqual({ "x-custom": "a, b" });
    expect(redactHeaders({ Authorization: "Bearer a", authorization: "Bearer b" }))
      .toEqual({ authorization: REDACTED });
  });
});
