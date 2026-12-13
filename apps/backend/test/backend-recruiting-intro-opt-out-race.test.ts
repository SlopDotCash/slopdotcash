// spec/backend/recruitingOptIn.md, "Story: Manage recruiting opt-in, sends, and my introductions"
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

const citation = 'spec/backend/recruitingOptIn.md, "Story: Manage recruiting opt-in, sends, and my introductions"';

function deliver(optedIn: number, closedAt: string | null, isPublic: number): number {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE points_members (github_id TEXT, login TEXT, closed_at TEXT, public INTEGER);" +
      "CREATE TABLE recruiting_opt_in (github_id TEXT, opted_in INTEGER);" +
      "CREATE TABLE recruiting_introductions (id TEXT);",
  );
  db.prepare("INSERT INTO points_members VALUES (?, ?, ?, ?)").run("42", "ada", closedAt, isPublic);
  db.prepare("INSERT INTO recruiting_opt_in VALUES (?, ?)").run("42", optedIn);
  const result = db
    .prepare(
      "INSERT INTO recruiting_introductions SELECT ? WHERE EXISTS (" +
        "SELECT 1 FROM points_members m JOIN recruiting_opt_in r ON r.github_id = m.github_id " +
        "WHERE m.github_id = ? AND lower(m.login) = lower(?) AND m.closed_at IS NULL " +
        "AND m.public = 1 AND r.opted_in = 1)",
    )
    .run("intro-1", "42", "ada");
  db.close();
  return Number(result.changes);
}

describe("recruiting introduction eligibility at delivery", () => {
  it(`delivers only while the target is still opted in, open, and public (${citation})`, () => {
    expect(deliver(1, null, 1)).toBe(1);
    expect(deliver(0, null, 1)).toBe(0);
    expect(deliver(1, "2026-12-12T00:00:00.000Z", 1)).toBe(0);
    expect(deliver(1, null, 0)).toBe(0);
  });
});
