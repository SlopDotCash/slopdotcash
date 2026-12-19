// spec/frontend/views.md, "An open security bounty reads closed from its exact UTC close time, and a close time that is not one closes it without hiding the project"; spec/backend/backlogRule.md, "A catch-up pause keeps a project in rotation for at most fourteen days"
const exactUtc = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;

/** @throws {never} */
export function isExactUtc(value: unknown): value is string {
  return typeof value === "string" && exactUtc.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;
}
