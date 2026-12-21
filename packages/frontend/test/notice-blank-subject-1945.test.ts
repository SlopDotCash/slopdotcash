// spec/frontend/presentation.md, "Each notice kind belongs to one of three Inbox categories"
import { describe, expect, it } from "vitest";
import { noticePresentation } from "../src/projections/notices.ts";

const notice = (kind: "project_ready" | "wallet_changed" | "security_case", subject: string) =>
  noticePresentation({ kind, eventKey: "k", subject, actionPath: "/projects/x" });

describe("notice presentation subject", () => {
  it("names a sender and a title when the subject is blank", () => {
    expect(notice("project_ready", "   ")).toEqual({ sender: "Slop", title: "Open for contributions", action: "Open project" });
    expect(notice("wallet_changed", "")).toEqual({ sender: "Wallets", title: "Wallet added", action: "Review wallets" });
    expect(notice("security_case", " ")).toEqual({ sender: "Security", title: "Case updated", action: "Open security cases" });
  });

  it("keeps a real subject, trimmed", () => {
    expect(notice("project_ready", "  fly.ai  ").sender).toBe("fly.ai");
    expect(notice("wallet_changed", "Base").title).toBe("Base wallet added");
  });
});
