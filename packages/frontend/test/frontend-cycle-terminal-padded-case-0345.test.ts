// spec/frontend/views.md, "A cycle page publishes the month's pay day, and reads late only when a published record shows the month unsettled after it"
import { describe, expect, it } from "vitest";
import { cycleTerminal, terminalMessage } from "../src/screens/cycles/stages.ts";

const record = (kind: string, state: string) => ({ kind, state }) as unknown as Parameters<typeof terminalMessage>[0];

describe("cycle recorded padded or in another case", () => {
  it("keeps its terminal message", () => {
    expect(terminalMessage(record(" External-Prize-Share ", "paid"))).toBe("External prize · not paid by Slop");
    expect(terminalMessage(record("monthly-pool", " Wound-Up "))).toBe("Vault returned · awards unfunded");
    expect(cycleTerminal(record("monthly-pool", " Closed-No-Awards "))).toBe(true);
  });

  it("leaves a live cycle non-terminal", () => {
    expect(terminalMessage(record("monthly-pool", "review"))).toBeUndefined();
    expect(cycleTerminal(record("monthly-pool", "review"))).toBe(false);
  });
});
