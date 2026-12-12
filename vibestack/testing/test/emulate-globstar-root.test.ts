import { describe, expect, it } from "vitest";
import { matchesPathGlob } from "../../emulate/server.ts";

describe("matchesPathGlob trailing globstar", () => {
  it("matches the root the globstar hangs from as well as everything under it", () => {
    expect(matchesPathGlob("/v1/**", "/v1")).toBe(true);
    expect(matchesPathGlob("/v1/**", "/v1/")).toBe(true);
    expect(matchesPathGlob("/v1/**", "/v1/messages")).toBe(true);
    expect(matchesPathGlob("/v1/**", "/v1/a/b")).toBe(true);
    expect(matchesPathGlob("/v1/**", "/v2")).toBe(false);
    expect(matchesPathGlob("/v1/**", "/v1x")).toBe(false);
  });

  it("keeps the other glob forms as they were", () => {
    expect(matchesPathGlob("/v1/**/messages", "/v1/messages")).toBe(true);
    expect(matchesPathGlob("/v1/*/messages", "/v1/chat/messages")).toBe(true);
    expect(matchesPathGlob("/v1/*/messages", "/v1/a/b/messages")).toBe(false);
    expect(matchesPathGlob("/**", "/")).toBe(true);
    expect(matchesPathGlob("/**", "/anything")).toBe(true);
  });
});
