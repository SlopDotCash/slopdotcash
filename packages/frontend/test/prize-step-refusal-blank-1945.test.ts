// spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"
import { describe, expect, it } from "vitest";
import { stepRefusedText } from "../src/wallets/prize/solanaPrizePlan.ts";

describe("Solana prize step refusal text", () => {
  it("still tells the sponsor to try again when the server's refusal text is blank", () => {
    expect(stepRefusedText("some_new_code", "   ")).toBe("This prize step could not be prepared. Try again.");
    expect(stepRefusedText("some_new_code", "\n\t ")).toBe("This prize step could not be prepared. Try again.");
  });

  it("keeps the server's text for an unknown refusal, without its padding", () => {
    expect(stepRefusedText("some_new_code", "  Something else went wrong.  ")).toBe("Something else went wrong.");
    expect(stepRefusedText("locked", "   ")).toBe(
      "The prize's money is still locked. Unused money can be withdrawn only after the payout deadline.",
    );
  });
});
