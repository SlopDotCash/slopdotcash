// spec/frontend/projectDrafts.md, "An administrator's manifest draft is cleared only after its exact submitted text was accepted or on discard"
import { describe, expect, it } from "vitest";
import { draftText, projectFieldsOf, withProjectField } from "../src/screens/admin/editor.ts";

describe("manifest draft field recording spelling", () => {
  it("reads and updates padded field names the same as ordinary ones", () => {
    expect(projectFieldsOf('{ " Name ": "Demo", " status ": "held" }')).toEqual({ name: "Demo", status: "held" });
    expect(projectFieldsOf("not json")).toBeUndefined();
    const updated = JSON.parse(withProjectField({ " name ": "Old", headline: "Hi" }, " Name ", "Demo")) as Record<string, unknown>;
    expect(updated).toEqual({ name: "Demo", headline: "Hi" });
    expect(JSON.parse(withProjectField({}, " customField ", 1))).toEqual({ customField: 1 });
  });

  it("saves a padded draft the same as an ordinary one", () => {
    const draft = (pad: (value: string) => string) => ({
      text: "{}",
      skill: { [pad("approvedScope")]: "Scope text" },
      asset: { network: pad("base"), kind: pad("token"), address: pad("0xasset"), symbol: pad("TOK") },
      assetSelected: true,
      status: pad("held"),
      reason: pad("review"),
    }) as never;
    const padded = (value: string) => ` ${value} `;
    const plain = (value: string) => value;
    expect(draftText(draft(padded))).toBe(draftText(draft(plain)));
    expect(JSON.parse(draftText(draft(plain)))).toEqual({
      text: "{}",
      skill: { approvedScope: "Scope text" },
      asset: { network: "base", kind: "token", address: "0xasset", symbol: "TOK" },
      assetSelected: true,
      status: "held",
      reason: "review",
    });
  });
});
