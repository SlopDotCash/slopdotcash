import { describe, expect, it } from "vitest";
import { ownerResponse } from "../src/screens/security/cases/labels.ts";

describe("ownerResponse", () => {
  it("skips a latest response event whose reason is only whitespace", () => {
    const record = { events: [{ kind: "decide", reason: "Approved" }, { kind: "decide", reason: "   " }] };
    expect(ownerResponse(record as never)).toBe("Approved");
  });
  it("still returns the latest ordinary response", () => {
    const record = { events: [{ kind: "decide", reason: "Approved" }, { kind: "request-information", reason: "Need more detail" }] };
    expect(ownerResponse(record as never)).toBe("Need more detail");
  });
});
