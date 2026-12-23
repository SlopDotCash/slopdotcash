// spec/security/reportDeposit.md, "A report that waits for its deposit belongs to its reporter alone"
import type { Statement } from "@repo/platform/d1";

export type CaseColumn = "c.id" | "d.case_id" | "i.case_id" | "s.case_id" | "security_cases.id" | "?";

const recordedColumns: Readonly<Record<string, CaseColumn>> = {
  "c.id": "c.id",
  "d.case_id": "d.case_id",
  "i.case_id": "i.case_id",
  "s.case_id": "s.case_id",
  "security_cases.id": "security_cases.id",
  "?": "?",
};

/** @throws {never} */
export function depositHeldOn(column: CaseColumn): Statement {
  const recorded = column.trim().toLowerCase().replace(/\s*\.\s*/gu, ".");
  const named = Object.hasOwn(recordedColumns, recorded) ? recordedColumns[recorded] : column;
  return { text: `EXISTS (SELECT 1 FROM security_report_deposits rd WHERE rd.case_id = ${named} AND rd.mode = 'asked' AND rd.paid_at IS NULL AND rd.outcome IS NULL)`, params: [] };
}

/** @throws {never} */
export function depositHeldFor(caseId: string): Statement {
  return { text: `SELECT 1 AS held WHERE ${depositHeldOn("?").text}`, params: [caseId.trim()] };
}
