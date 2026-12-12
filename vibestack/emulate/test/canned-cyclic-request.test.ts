import { expect, it } from "vitest";
import { createCannedMatcher } from "../fixtures.ts";

it("matches a request that refers to itself instead of overflowing the stack", () => {
  const matcher = createCannedMatcher({ rules: [{ textContains: "hello", respond: "ok" }] });
  const req: { text: string; body?: unknown; messages?: unknown[] } = { text: "hello" };
  req.body = req;
  req.messages = [req];
  expect(matcher.match(req)).toBe("ok");
  const shared = { content: "hello" };
  expect(matcher.match({ messages: [shared, shared] })).toBe("ok");
});
