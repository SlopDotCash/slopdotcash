// spec/security/remediation.md, "Story: Verify remediation and approve exact disclosure independently"; spec/security/remediation.md, "Only separately approved exact redacted content is disclosed, with embargo history"; spec/settlement/directBounty.md, "A standard award freezes its network, asset and two split amounts"
import { describe, expect, it } from "vitest";
import { actionSpec, initialValues, orderedActions } from "../src/screens/security/cases/actionSpec.ts";
import { maintainerCase } from "../src/screens/security/cases/fixtures.ts";

describe("security case state forms open on the current state", () => {
  it("does not open remediation set to investigating on a resolved case", () => {
    const spec = actionSpec("remediation", { ...maintainerCase, remediationState: "resolved" });
    expect(spec).not.toBeNull();
    expect(initialValues(spec!).remediationState).toBe("resolved");
  });

  it("does not open disclosure set to embargoed on a redaction-approved case", () => {
    const spec = actionSpec("disclosure", { ...maintainerCase, disclosureState: "redaction-approved" });
    expect(spec).not.toBeNull();
    expect(initialValues(spec!).disclosureState).toBe("redaction-approved");
  });

  it("still opens on the first state before remediation starts", () => {
    const spec = actionSpec("remediation", { ...maintainerCase, remediationState: "not-started" });
    expect(spec).not.toBeNull();
    expect(initialValues(spec!).remediationState).toBe("investigating");
  });
});

describe("security case payment forms open on the settlement network", () => {
  const awaiting = {
    ...maintainerCase,
    paymentNetworks: ["base-mainnet", "solana-mainnet"],
    settlement: { state: "awaiting-external-payment", network: "solana-mainnet" },
  };

  it("does not open refresh payment on the first network when the settlement is on another", () => {
    const spec = actionSpec("prepare-payment", awaiting);
    expect(spec).not.toBeNull();
    expect(initialValues(spec!).network).toBe("solana-mainnet");
  });

  it("still opens on the first network before a settlement exists", () => {
    const spec = actionSpec("prepare-payment", { ...awaiting, settlement: null });
    expect(spec).not.toBeNull();
    expect(initialValues(spec!).network).toBe("base-mainnet");
  });
});

describe("security case actions are offered once", () => {
  it("orders a duplicated allowed action once", () => {
    const record = { ...maintainerCase, allowedActions: ["verify-link", "verify-link", "remediation", "remediation"] };
    expect(orderedActions(record, false)).toEqual(["verify-link", "remediation"]);
  });
});
