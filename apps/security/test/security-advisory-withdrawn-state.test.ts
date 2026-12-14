// spec/security/cases.md, "Story: Import reports filed straight on GitHub without a maintainer pressing import"
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { advisoryStateValues } from "../src/cases/advisoryStates.vibe";
import { advisoryStateLabel } from "../src/client/advisoryState.ts";

const citation =
  'spec/security/cases.md, "Story: Import reports filed straight on GitHub without a maintainer pressing import"';

describe("security advisory withdrawn state", () => {
  it(`recognises and labels a withdrawn advisory (${citation})`, () => {
    expect(advisoryStateValues.has("withdrawn")).toBe(true);
    expect(advisoryStateLabel("withdrawn")).toBe("Withdrawn");
  });

  it(`migration 0253 stores withdrawn and keeps existing rows (${citation})`, () => {
    const db = new DatabaseSync(":memory:");
    db.exec(
      "CREATE TABLE security_advisory_states (repository TEXT NOT NULL, ghsa TEXT NOT NULL, state TEXT NOT NULL CHECK (state IN ('triage', 'draft', 'published', 'closed')), changed_at TEXT NOT NULL, PRIMARY KEY (repository, ghsa))",
    );
    db.prepare(
      "INSERT INTO security_advisory_states (repository, ghsa, state, changed_at) VALUES ('owner/repo', 'GHSA-1', 'published', '2026-12-13T00:00:00.000Z')",
    ).run();
    db.exec(
      readFileSync(new URL("../../../migrations/0253_security_advisory_withdrawn_state.sql", import.meta.url), "utf8"),
    );
    db.prepare("UPDATE security_advisory_states SET state = 'withdrawn' WHERE ghsa = 'GHSA-1'").run();
    const row = db.prepare("SELECT state FROM security_advisory_states WHERE ghsa = 'GHSA-1'").get() as {
      state: string;
    };
    expect(row.state).toBe("withdrawn");
    db.close();
  });
});
