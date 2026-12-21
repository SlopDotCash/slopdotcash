// spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"
import { describe, expect, it } from "vitest";
import { stepRefusedText } from "../src/wallets/prize/solanaPrizePlan.ts";

describe("prize step refusal recording spelling", () => {
  it("reads a padded or differently-cased code the same as an ordinary one", () => {
    expect(stepRefusedText(" Not_Owner ", "raw")).toBe("Connect the wallet that created this prize.");
    expect(stepRefusedText("WINDOW_ENDED", "raw")).toBe("The prize window has ended.");
    expect(stepRefusedText("not_owner", "raw")).toBe("Connect the wallet that created this prize.");
  });

  it("still falls back for an unknown code and a blank message", () => {
    expect(stepRefusedText("mystery", "  Something specific.  ")).toBe("Something specific.");
    expect(stepRefusedText("mystery", "   ")).toBe("This prize step could not be prepared. Try again.");
    expect(stepRefusedText("", "")).toBe("This prize step could not be prepared. Try again.");
  });
});
