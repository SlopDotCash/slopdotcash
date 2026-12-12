/** The reviewed plan inputs the Solana planners read are written by hand from
 * the deploy runbooks; a file saved with a UTF-8 byte order mark must parse
 * as the JSON it is, while malformed JSON still refuses. No validator. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readPlanInput } from "../scripts/plan-input.mjs";

function withInput(text, run) {
  const scratch = mkdtempSync(join(tmpdir(), "slop-plan-input-"));
  try {
    const file = join(scratch, "input.json");
    writeFileSync(file, text);
    return run(file);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

test("a BOM-prefixed reviewed plan input parses as its JSON", () => {
  const payload = { mode: "initialize", cap: "1000" };
  withInput(`\uFEFF${JSON.stringify(payload)}`, (file) => {
    assert.deepEqual(readPlanInput(file), payload);
  });
});

test("a byte order mark inside a string value is kept", () => {
  withInput('{"name":"\uFEFFprize"}', (file) => {
    assert.deepEqual(readPlanInput(file), { name: "\uFEFFprize" });
  });
});

test("malformed plan input still throws instead of being read as empty", () => {
  withInput("\uFEFF{broken", (file) => {
    assert.throws(() => readPlanInput(file), SyntaxError);
  });
});
