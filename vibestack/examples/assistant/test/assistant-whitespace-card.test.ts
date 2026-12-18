import { describe, expect, it, vi } from "vitest";

vi.mock("../gen/assistant.ts", () => ({
  initial: {},
  parseEvent: () => undefined,
  parseSender: () => undefined,
  parseState: () => undefined,
  seen: () => ({}),
  declassifyCardSaved: () => false,
  step: (s: unknown) => ({ state: s }),
}));

import { validateHearPayload } from "../deploy/lib.ts";

describe("validateHearPayload saveCard", () => {
  it("refuses a whitespace-only card", () => {
    expect(validateHearPayload({ saveCard: "   ", said: "begin" })).toMatchObject({ ok: false, status: 400 });
  });
  it("still accepts a card with internal spaces", () => {
    expect(validateHearPayload({ saveCard: "4242 4242", said: "begin" })).toMatchObject({ ok: true });
  });
});
