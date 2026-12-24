import { describe, expect, it } from "vitest";
import { cycleTerminal, terminalMessage } from "../src/screens/cycles/stages.ts";

const record = (kind: string, state: string) => ({ kind, state }) as never;

describe("a terminal cycle recorded with underscores", () => {
  it("still reads as terminal", () => {
    expect(terminalMessage(record("monthly-pool", "wound_up"))).toBe("Vault returned · awards unfunded");
    expect(terminalMessage(record("monthly-pool", "wound-up"))).toBe("Vault returned · awards unfunded");
    expect(terminalMessage(record("external_prize_share", "paid"))).toBe("External prize · not paid by Slop");
    expect(cycleTerminal(record("monthly-pool", "closed_no_awards"))).toBe(true);
    expect(cycleTerminal(record("monthly-pool", "closed-no-awards"))).toBe(true);
    expect(cycleTerminal(record("monthly-pool", "wound_up"))).toBe(true);
  });
  it("still leaves a cycle in review alone", () => {
    expect(terminalMessage(record("monthly-pool", "review"))).toBeUndefined();
    expect(cycleTerminal(record("monthly-pool", "review"))).toBe(false);
    expect(cycleTerminal(undefined)).toBe(false);
  });
});
