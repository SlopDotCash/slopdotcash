import { describe, expect, it } from "vitest";
import { errorText } from "../conform-worker.ts";

describe("errorText", () => {
  it("says what a thrown plain object holds", () => {
    expect(errorText({ code: "E_DRIVER", at: 3 })).toContain("E_DRIVER");
    expect(errorText({ code: "E_DRIVER" })).not.toBe("[object Object]");
  });
  it("still reads errors and strings as before", () => {
    expect(errorText(new Error("boom"))).toBe("boom");
    expect(errorText("plain")).toBe("plain");
  });
});
