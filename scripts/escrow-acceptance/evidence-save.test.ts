import { expect, test } from "bun:test";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Evidence, saveEvidence } from "./shared";

test("concurrent evidence saves do not rename each other's temporary file away", async () => {
  const directory = mkdtempSync(join(tmpdir(), "slop-evidence-save-"));
  try {
    const evidence = (runId: string) =>
      ({
        schema: "slop-escrow-acceptance:v1",
        runId,
        errors: Array.from({ length: 2000 }, () => runId),
      }) as unknown as Evidence;
    const saves = Array.from({ length: 20 }, (_, index) =>
      saveEvidence(directory, evidence(`run-${index}`)),
    );
    // Every save resolves: none loses its temporary file to a sibling save.
    await Promise.all(saves);
    const saved = JSON.parse(
      readFileSync(join(directory, "evidence.json"), "utf8"),
    ) as Evidence;
    expect(saved.runId).toMatch(/^run-\d+$/u);
    expect(readdirSync(directory)).toEqual(["evidence.json"]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
