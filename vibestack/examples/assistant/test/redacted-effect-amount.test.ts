import { describe, expect, it, vi } from "vitest";

vi.mock("../gen/assistant.ts", () => ({
  initial: () => ({ tag: "Idle" }),
  parseEvent: (value: unknown) => value,
  step: (state: unknown) => state,
}));

import { parseRedactedEffect } from "../deploy/lib.ts";

describe("parseRedactedEffect Submitted amount", () => {
  it("rejects a negative amount", () => {
    expect(parseRedactedEffect({ tag: "Submitted", page: "Genuine", amount: -5 })).toBeUndefined();
  });
  it("keeps a non-negative amount", () => {
    expect(parseRedactedEffect({ tag: "Submitted", page: "Genuine", amount: 5 })).toEqual({ tag: "Submitted", page: "Genuine", amount: 5 });
  });
});
