import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { gradleRunner } from "../runners.ts";

const dirs: string[] = [];
const PASSING = '<?xml version="1.0"?><testsuite><testcase classname="AppTest" name="works" time="0.01"/></testsuite>';
const FAILING = '<?xml version="1.0"?><testsuite><testcase classname="AppTest" name="works" time="0.01"><failure message="boom"/></testcase></testsuite>';

function project(gradlew: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-qa-gradle-"));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, "gradlew"), gradlew, { mode: 0o755 });
  fs.writeFileSync(path.join(dir, "AppTest.kt"), "class AppTest {\n  @Test fun works() {}\n}\n", "utf8");
  const reportDir = path.join(dir, "build", "test-results", "test");
  fs.mkdirSync(reportDir, { recursive: true });
  fs.writeFileSync(path.join(reportDir, "TEST-AppTest.xml"), PASSING, "utf8");
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const run = (root: string) => gradleRunner.runBatch({
  root,
  ownerDir: root,
  ownerRelPrefix: "",
  testFiles: ["AppTest.kt"],
  storiesByFile: new Map(),
  specDir: "spec",
});

describe("gradleRunner JUnit reports", () => {
  it("does not pass a file on a stale report when the run itself fails", async () => {
    const root = project("#!/bin/sh\necho 'compile failed' >&2\nexit 1\n");
    const outcome = await run(root);
    expect(outcome.exitCode).toBe(1);
    expect(outcome.fileResults.get("AppTest.kt")?.passed).toBe(false);
    expect(outcome.fileResults.get("AppTest.kt")?.assertions).toHaveLength(0);
  });

  it("reads the report this run wrote, even when the tests fail", async () => {
    const root = project(`#!/bin/sh\nprintf '%s' '${FAILING}' > build/test-results/test/TEST-AppTest.xml\nexit 1\n`);
    const outcome = await run(root);
    expect(outcome.exitCode).toBe(1);
    const file = outcome.fileResults.get("AppTest.kt");
    expect(file?.passed).toBe(false);
    expect(file?.assertions).toHaveLength(1);
    expect(file?.assertions[0]?.status).toBe("failed");
  });
});
