// spec/backend/projects.md, "Appending a repository pauses the project and its work counts from next month"

/** @throws {never} */
export function exactUtcMonthStart(value: unknown): value is string {
  return typeof value === "string" && /^[0-9]{4}-[0-9]{2}-01T00:00:00\.000Z$/u.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString() === value;
}
