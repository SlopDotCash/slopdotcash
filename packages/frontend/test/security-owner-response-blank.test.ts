// spec/security/cases.md, "Current technical approvers and triagers request information on the current report version"
import { describe, expect, it } from "vitest";
import type { SecurityCase } from "../src/screens/security/cases/case.schema.ts";
import { ownerResponse } from "../src/screens/security/cases/labels.ts";

const record = (events: ReadonlyArray<{ kind: string; reason: string | null }>): SecurityCase =>
  ({ events }) as unknown as SecurityCase;

describe("ownerResponse", () => {
  it("shows the latest response that says something", () => {
    expect(ownerResponse(record([
      { kind: "decide", reason: "Needs a smaller reproducer." },
      { kind: "request-information", reason: "   " },
    ]))).toBe("Needs a smaller reproducer.");
    expect(ownerResponse(record([
      { kind: "decide", reason: "First." },
      { kind: "decide", reason: "Latest." },
    ]))).toBe("Latest.");
  });

  it("shows nothing when every response reason is blank", () => {
    expect(ownerResponse(record([{ kind: "decide", reason: " \n\t" }]))).toBeNull();
    expect(ownerResponse(record([]))).toBeNull();
  });
});
