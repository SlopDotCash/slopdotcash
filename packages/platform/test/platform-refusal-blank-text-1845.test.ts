// spec/points/window.md, "Publication needs a verified complete census; a failure keeps the previous window"
import { describe, expect, it } from "vitest";
import { failureText } from "../src/refusal.ts";

describe("failureText", () => {
  it("skips blank messages and tags instead of reporting whitespace", () => {
    expect(failureText({ reason: "   ", message: "census incomplete" })).toBe("census incomplete");
    expect(failureText({ reason: " ", _tag: " " })).toBe("Failure");
    expect(failureText({ reason: "census incomplete" })).toBe("census incomplete");
    expect(failureText({ _tag: "CensusFailed" })).toBe("CensusFailed");
  });
});
