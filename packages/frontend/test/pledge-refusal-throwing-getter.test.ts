// spec/frontend/vaultLocks.md, "A vault with month locks refuses a withdrawal into its locked funds before the wallet is asked, and Slop's own guard applies only to a vault without them"
import { describe, expect, it } from "vitest";
import { errorText, pledgedFundsRefusal } from "../src/wallets/owner/pledgeRefusals.ts";

describe("pledge refusal reading of a thrown wallet error", () => {
  it("skips a nested field whose getter throws instead of throwing itself", () => {
    const caught = {
      message: "wallet declined",
      get data(): unknown {
        throw new Error("unreadable");
      },
    };
    expect(errorText(caught)).toEqual(["wallet declined"]);
    expect(pledgedFundsRefusal(caught)).toBeUndefined();
  });

  it("still reads readable nested fields around the throwing one", () => {
    const caught = {
      get cause(): unknown {
        throw new Error("unreadable");
      },
      error: { message: "nested refusal" },
    };
    expect(errorText(caught)).toEqual(["nested refusal"]);
  });

  it("still reads a plain nested error as before", () => {
    expect(errorText({ message: "outer", cause: { message: "inner" } })).toEqual(["outer", "inner"]);
    expect(errorText("plain")).toEqual(["plain"]);
  });
});
