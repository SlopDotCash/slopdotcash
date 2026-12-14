import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The Aggregate version is the change-detection key for the decoded account state, so every column
// accountReads selects must appear in accountVersion's tuple for that table — otherwise a change to
// the omitted column (a rotated verification token_hash, a replaced unsubscribe token) leaves the
// version byte-identical while the decoded state differs.
const source = fs.readFileSync(path.join(import.meta.dirname, "../src/accounts/store/codec.vibe"), "utf8");

function section(name: string): string {
  const start = source.indexOf(`export function ${name}`);
  const end = source.indexOf("
export function", start + 1);
  return source.slice(start, end === -1 ? undefined : end);
}

function columnsOf(text: string, pattern: RegExp): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const match of text.matchAll(pattern)) {
    const [, columns, table] = match;
    if (columns !== undefined && table !== undefined) {
      const list = columns.split(",").map((c) => c.trim());
      if (list.length > (out.get(table)?.length ?? 0)) out.set(table, list);
    }
  }
  return out;
}

describe("accountVersion covers accountReads", () => {
  it("versions every column the reads decode, table by table", () => {
    const reads = columnsOf(section("accountReads"), /SELECT ([a-z_, ]+) FROM (\w+) WHERE/g);
    const versionText = section("accountVersion");
    const versions = columnsOf(versionText, /json_group_array\(json_array\(([a-z_, ]+)\)\) FROM (\w+) WHERE/g);
    for (const match of versionText.matchAll(/json_group_array\((\w+)\) FROM (\w+) WHERE/g)) {
      if (match[1] !== undefined && match[2] !== undefined) versions.set(match[2], [match[1]]);
    }
    expect(reads.size).toBeGreaterThan(0);
    for (const [table, columns] of reads) {
      expect(versions.get(table), table).toEqual(columns);
    }
  });
});
