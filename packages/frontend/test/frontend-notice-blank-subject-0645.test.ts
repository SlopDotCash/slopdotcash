import { describe, expect, it } from "vitest";
import { noticePresentation } from "../src/projections/notices.ts";

const notice = (kind: string, subject: string) =>
  noticePresentation({ kind, eventKey: "", subject, actionPath: "/", pointsDisputeReceipt: false } as never);

describe("notice presentation", () => {
  it("names the sender and case when the subject is blank", () => {
    expect(notice("project_ready", "  ")).toEqual({ sender: "Slop", title: "Open for contributions", action: "Open project" });
    expect(notice("security_case", "")).toEqual({ sender: "Security", title: "Case updated", action: "Open security cases" });
    expect(notice("wallet_changed", " ")).toEqual({ sender: "Wallets", title: "Wallet added", action: "Review wallets" });
  });

  it("trims a padded subject", () => {
    expect(notice("wallet_changed", " Base ").title).toBe("Base wallet added");
    expect(notice("project_ready", " Acme ").sender).toBe("Acme");
  });
});
