// spec/security/privateReports.md, "Unlisted reports get their own daily share and never go before a listed project's"
import type { Statement } from "@repo/platform/d1";

export type LaneColumn = "a.case_id" | "c.id" | "d.case_id" | "i.case_id" | "security_cases.id";

/** @throws {never} */
export function unlistedCase(column: LaneColumn): Statement {
  return { text: `EXISTS (SELECT 1 FROM security_cases lane_case JOIN projects lane_project ON lane_project.id = lane_case.project_id WHERE lane_case.id = ${column} AND json_extract(lane_project.manifest, '$.listingTier') = 'unlisted')`, params: [] };
}
