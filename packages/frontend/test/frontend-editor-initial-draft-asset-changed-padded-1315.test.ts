// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { changedFields, initialDraft, withAsset } from "../src/screens/admin/editor.ts";

const project = { status: " active ", raw: {}, manifest: { reward: { kind: "monthly-pool", chain: "base" } } } as never;
const stored = (pad: (value: string) => string) => JSON.stringify({
  text: "{}",
  skill: {},
  asset: { network: pad("solana"), kind: "token", address: pad("0xasset"), symbol: pad("TOK") },
  assetSelected: true,
  status: pad("held"),
  reason: pad("review"),
});
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("saved draft recording spelling", () => {
  it("opens a padded saved draft the same as an ordinary one", () => {
    expect(initialDraft(project, stored(padded))).toEqual(initialDraft(project, stored(plain)));
    const opened = initialDraft(project, stored(plain));
    expect(opened.asset).toEqual({ network: "solana", kind: "token", address: "0xasset", symbol: "TOK" });
    expect(opened.status).toBe("held");
    expect(opened.reason).toBe("review");
  });

  it("switches asset kind recorded padded the same as an ordinary one", () => {
    const current = { network: "base", kind: "stablecoin", address: "0xcoin", symbol: "USDC" } as never;
    expect(withAsset(current, { kind: " Token " } as never)).toEqual(withAsset(current, { kind: "token" } as never));
    expect(withAsset(current, { kind: "token" } as never)).toEqual({ network: "base", kind: "token", address: "", symbol: "" });
    const recorded = { network: " Base ", kind: " Stablecoin ", address: " 0xold ", symbol: " OLD " } as never;
    expect(withAsset(recorded, {})).toEqual(withAsset({ network: "base", kind: "stablecoin", address: "0xold", symbol: "OLD" } as never, {}));
  });

  it("reports only real changes when field names are recorded padded", () => {
    expect(changedFields({ " Name ": "Demo", status: "active" }, { name: "Demo", status: "held" })).toEqual(["status"]);
    expect(changedFields({ " customField ": 1 }, { customField: 2 })).toEqual(["customField"]);
    expect(changedFields({ name: "Demo" }, { name: "Demo" })).toEqual([]);
  });
});
