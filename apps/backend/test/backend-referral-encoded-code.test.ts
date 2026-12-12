// spec/backend/referralCodes.md, "A current reservation resolves through current open membership"
import { describe, expect, it } from "vitest";
import { referralCodeText } from "../src/referrals/codeText.ts";

describe("referral link name", () => {
  it('reads the name a percent-encoded referral link carries (spec/backend/referralCodes.md, "A current reservation resolves through current open membership")', () => {
    expect(referralCodeText("%6fwn-login")).toBe("own-login");
    expect(referralCodeText("own%2Dlogin/")).toBe("own-login");
    expect(referralCodeText("own-login")).toBe("own-login");
    expect(referralCodeText("own%2Flogin")).toBe("own/login");
    expect(referralCodeText("%256fwn-login")).toBe("%6fwn-login");
    expect(referralCodeText("%zz")).toBe("");
  });
});
