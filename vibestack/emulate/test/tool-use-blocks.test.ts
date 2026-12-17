import { describe, expect, it } from "vitest";
import { createCannedMatcher } from "../fixtures.ts";
describe("createCannedMatcher tool_use blocks", () => {
  it("matches a rule by an Anthropic-style tool_use block name", () => {
    const matcher = createCannedMatcher({ rules: [{ tool: "get_weather", respond: "sunny" }] });
    const req = { messages: [{ role: "assistant", content: [{ type: "tool_use", id: "t1", name: "get_weather", input: {} }] }] };
    expect(matcher.match(req)).toBe("sunny");
  });
  it("still matches declared tools", () => {
    const matcher = createCannedMatcher({ rules: [{ tool: "search", respond: "ok" }] });
    expect(matcher.match({ tools: [{ name: "search" }] })).toBe("ok");
  });
});
