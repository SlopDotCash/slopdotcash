// spec/security/reportNotices.md, "Each ISO week a project with reports undecided 7+ days sends its reviewers one Inbox notice"
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

const citation =
  'spec/security/reportNotices.md, "Each ISO week a project with reports undecided 7+ days sends its reviewers one Inbox notice"';

// The steward-fallback predicate from reminders.vibe: a project with no
// technical approvers names the steward, whether the list is missing,
// empty, or null.
const fallback = `NOT EXISTS (SELECT 1 FROM json_each(manifest, '$.securityBounty.approvers.technical') a WHERE typeof(json_extract(a.value, '$.githubId')) = 'text' AND length(json_extract(a.value, '$.githubId')) BETWEEN 1 AND 20 AND json_extract(a.value, '$.githubId') GLOB '[1-9]*' AND json_extract(a.value, '$.githubId') NOT GLOB '*[^0-9]*')`;

describe("security reminder steward fallback", () => {
  it(`names the steward when technical approvers are missing, empty, or null (${citation})`, () => {
    const db = new DatabaseSync(":memory:");
    const check = db.prepare(`SELECT ${fallback} AS fallback FROM (SELECT ? AS manifest)`);
    const manifests = [
      JSON.stringify({ securityBounty: { approvers: {} } }),
      JSON.stringify({ securityBounty: { approvers: { technical: [] } } }),
      JSON.stringify({ securityBounty: { approvers: { technical: null } } }),
      JSON.stringify({ securityBounty: { approvers: { technical: ["alice"] } } }), JSON.stringify({ securityBounty: { approvers: { technical: [{ githubId: "alice" }] } } }), JSON.stringify({ securityBounty: { approvers: { technical: [{ githubId: 123 }] } } }), JSON.stringify({ securityBounty: { approvers: { technical: [{}] } } }), JSON.stringify({ securityBounty: { approvers: { technical: [{ githubId: "42" }] } } }),
    ];
    expect(manifests.map((manifest) => (check.get(manifest) as { fallback: number }).fallback)).toEqual([1, 1, 1, 1, 1, 1, 1, 0]);
  });
});
