// spec/settlement/prizePots.md, "Standings are labelled not final, and a written list is shown as it is"; spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"
import { describe, expect, it } from "vitest";
import { prizeExplorer, refusedText, stepRefusedText } from "../src/screens/prizes/text.ts";

describe("prize pick refusal text", () => {
  it("names a known refusal and humanizes an unknown one", () => {
    expect(refusedText("over_balance")).toBe(
      "Slop refused these picks: they add up to more than the prize's free balance. Check them and submit again.",
    );
    expect(refusedText("some_new_code")).toBe(
      "Slop refused these picks: some new code. Check them and submit again.",
    );
  });

  it("does not resolve an unknown refusal through Object.prototype", () => {
    for (const refusal of ["toString", "constructor", "hasOwnProperty"]) {
      expect(refusedText(refusal)).toBe(
        `Slop refused these picks: ${refusal}. Check them and submit again.`,
      );
    }
    expect(refusedText("__proto__")).toBe(
      "Slop refused these picks:   proto  . Check them and submit again.",
    );
  });
});

describe("Solana prize step refusal text", () => {
  it("names each refusal of the step route, keeps the server's text for an unknown one, and links the right explorer", () => {
    expect(stepRefusedText("locked", "The prize's free funds are still locked.")).toBe("The prize's money is still locked. Unused money can be withdrawn only after the payout deadline.");
    expect(stepRefusedText("not_owner", "x")).toBe("Connect the wallet that created this prize.");
    expect(stepRefusedText("no_signed_list", "x")).toBe("Slop has not signed this batch of picks yet.");
    expect(stepRefusedText("some_new_code", "Something else went wrong.")).toBe("Something else went wrong.");
    expect(stepRefusedText("toString", "")).toBe("This prize step could not be prepared. Try again.");
    const address = "11111111111111111111111111111111";
    const signature = "1".repeat(64);
    expect(prizeExplorer("solana-mainnet", address)).toBe(`https://explorer.solana.com/address/${address}`);
    expect(prizeExplorer("solana-mainnet", signature)).toBe(`https://explorer.solana.com/tx/${signature}`);
    expect(prizeExplorer("base-mainnet", `0x${"ab".repeat(20)}`)).toBe(`https://basescan.org/address/0x${"ab".repeat(20)}`);
    expect(prizeExplorer("robinhood-mainnet", `0x${"ab".repeat(32)}`)).toBe(`https://robinhoodchain.blockscout.com/tx/0x${"ab".repeat(32)}`);
  });
});
