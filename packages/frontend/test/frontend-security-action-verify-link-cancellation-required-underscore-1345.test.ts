import { describe, expect, it } from "vitest";
import { actionFields, actionSpec, orderedActions } from "../src/screens/security/cases/actionSpec.ts";

const record = (fields: Record<string, unknown>) => fields as never;

describe("a security case action recorded with underscores", () => {
  it("still offers and orders its forms", () => {
    expect(actionSpec("verify_link", record({ advisory: null, reporter: null }))?.title).toBe("Verify report");
    expect(actionSpec("reject_link", record({}))?.title).toBe("Reject this link");
    expect(actionSpec("request_information", record({}))?.title).toBe("Request info");
    expect(orderedActions(record({ allowedActions: ["verify_link", "decide_appeal", "not_an_action"] }), false)).toEqual(["verify-link", "decide-appeal"]);
    const spec = actionSpec("verify_payment", record({}));
    expect(spec).not.toBeNull();
    expect(actionFields("verify_payment", spec as never, { transactionIds: "a b", confirmation: true })).toEqual({ ok: true, fields: { transactionIds: ["a", "b"], confirmation: true } });
  });
  it("still reads its recovery, award terms and current choice", () => {
    const recovery = (mode: string) => actionSpec("recover_payment", record({ settlement: { recovery: { mode } } }));
    expect(recovery("cancellation_required")?.submit).toBe("Verify");
    expect(recovery("cancellation_required")?.fields[0]?.name).toBe("cancellationTransactionId");
    expect(recovery("resume_original")?.submit).toBe("Resume");
    expect(recovery("legacy_manual")).toBeNull();
    const award = (fundingPolicy: string) => actionSpec("award", record({ terms: { fundingPolicy, grossMinor: "1000000", decimals: 6, currency: "USDC" }, paymentRail: "direct", awardFunds: null, reporter: null }));
    expect(award("after_approval")).toEqual(award("after-approval"));
    const remediation = actionSpec("remediation", record({ remediationState: "mitigation_verified" }));
    const state = remediation?.fields.find((field) => field.name === "remediationState");
    expect(state?.kind === "select" ? state.options[0]?.[0] : undefined).toBe("mitigation-verified");
  });
});
