import { describe, expect, it } from "vitest";
import { unreadableDetail } from "../src/route/refusal.ts";

describe("unreadable reply detail", () => {
  it("names a JSON scalar as JSON, not prose", () => {
    expect(unreadableDetail('"ok"')).toBe("reply was JSON, but not an object or array");
    expect(unreadableDetail("42")).toBe("reply was JSON, but not an object or array");
    expect(unreadableDetail("null")).toBe("reply was JSON, but not an object or array");
    expect(unreadableDetail("true")).toBe("reply was JSON, but not an object or array");
  });

  it("keeps the prose and cut-off readings", () => {
    expect(unreadableDetail("true story, no JSON here")).toBe("reply had prose before the JSON");
    expect(unreadableDetail('{"a":1')).toBe("reply JSON was cut off or followed by prose");
    expect(unreadableDetail(undefined)).toBe("reply had no text block");
  });
});
