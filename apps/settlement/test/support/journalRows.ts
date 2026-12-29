import { DatabaseSync } from "node:sqlite";

export interface JournalRow {
  readonly key: string;
  readonly value: string;
}

/** @throws {Error} */
export function journalRows(path: string): ReadonlyArray<JournalRow> {
  const file = new DatabaseSync(path);
  try {
    return file.prepare("SELECT key, value FROM signer_journal ORDER BY key").all().map((row) => ({ key: String(row.key), value: String(row.value) }));
  } finally {
    file.close();
  }
}

/** @throws {Error} */
export function storeJournalRows(path: string, rows: ReadonlyArray<JournalRow>): void {
  const file = new DatabaseSync(path);
  try {
    file.exec("CREATE TABLE IF NOT EXISTS signer_journal (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT");
    for (const row of rows) file.prepare("INSERT INTO signer_journal (key, value) VALUES (?, ?)").run(row.key, row.value);
  } finally {
    file.close();
  }
}

export function attemptRows(rows: ReadonlyArray<JournalRow>): ReadonlyArray<JournalRow> {
  return rows.filter((row) => !row.key.startsWith("binding-checked:"));
}
