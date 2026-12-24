import { describe, expect, it } from "vitest";
import { stepKey, stepRefusedText } from "../src/wallets/prize/solanaPrizePlan.ts";

const prepared = (step: string, offset?: string) => ({ step, plan: { offset } }) as never;

describe("a prize step recorded with underscores", () => {
  it("still keys the same as the hyphen spelling", () => {
    expect(stepKey(prepared("picks_commit", "50"))).toBe("picks-commit:50");
    expect(stepKey(prepared("Picks Open"))).toBe("picks-open:");
    expect(stepKey(prepared("picks-stage", "0"))).toBe("picks-stage:0");
  });
  it("still reads a hyphen-spelled refusal code", () => {
    expect(stepRefusedText("prizes-not-open", "")).toBe("Prizes are not open on this network yet.");
    expect(stepRefusedText("Already Created", "")).toBe("This prize has already been created. Reload the page.");
    expect(stepRefusedText("already_created", "")).toBe("This prize has already been created. Reload the page.");
    expect(stepRefusedText("something_else", "Try later.")).toBe("Try later.");
  });
});
