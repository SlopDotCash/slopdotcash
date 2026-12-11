// spec/slopbot/closure.md, "The evidence finding names a field that the declared change types of a signed Slop submission require"
import { Arbitrary } from "effect";
import { contract } from "vibestack/testing";
import { type MissingEvidence, type PolicyText, hasSlopParticipationFooter, missingSubmissionEvidence } from "./evidence.ts";

function exactly<I, O>(cases: ReadonlyArray<readonly [I, O]>, run: (input: I) => O) {
  return contract({
    input: Arbitrary.Constant(cases),
    run: (all) => all.map(([input]) => run(input)),
    invariant: (all, outcomes) => all.every(([, expected], index) => JSON.stringify(outcomes[index]) === JSON.stringify(expected)),
  });
}

const footer = "Made via @slopdotcash";
const guideText = [
  "## Evidence",
  "- Change types: docs, non-ui, ui, performance, hardware",
  "- Test results:",
  "- Proof of change:",
  "- Runtime logs:",
  "- UI video:",
  "- Benchmarks:",
  "- On-device testing:",
].join("\n");
const guide: PolicyText = { path: "CONTRIBUTING.md", text: guideText, truncated: false };
const screenshotGuide: PolicyText = { path: ".github/CONTRIBUTING.md", text: `${guideText}\n- \`UI screenshots:\` links`, truncated: false };
const tests = "- Test results: pnpm test passed all forty cases";
const proof = "- Proof of change: https://slop.cash/proof/1";
const logs = "- Runtime logs: https://logs.slop.test/runs/42";
const video = "- UI video: https://videos.slop.test/clips/7";

function signed(...fields: string[]) {
  return ["Work", "", "## Evidence", ...fields, "", footer].join("\n");
}

function missing(source: string, ...fields: string[]): MissingEvidence {
  return { source, quote: "## Evidence", fields };
}

export const theFooterCountsOnlyWhenVisible = exactly<string, boolean>([
  [`Work\n\n${footer}`, true],
  [`Work\n\n${footer}   `, true],
  [`Work\n<!-- ${footer} -->`, false],
  [`Work \`<!--\` quoted\n\n${footer}`, true],
  [`Work \`\`<!--\`\` quoted\n\n${footer}`, true],
  [`Work \`<!--\n\` quoted\n\n${footer}`, true],
  [`Work \`\`<!--\n\` still code\n\`\` quoted\n\n${footer}`, true],
  [`Work \` stray\n<!-- ${footer} -->`, false],
  [`Work \`x\n<!--\n\`\n${footer}\n-->`, false],
  [`Work\n\`\`\`\n${footer}\n\`\`\``, false],
  [`Work ${footer}`, false],
], hasSlopParticipationFooter);

export const theFindingNamesEachMissingFieldInDevelopmentsOrder = exactly<readonly [string, readonly PolicyText[]], MissingEvidence | null>([
  [[signed("- Change types: non-ui", tests, logs), [guide]], missing("CONTRIBUTING.md", "Proof of change")],
  [[signed("- Change types: non-ui", tests, proof, logs), [guide]], null],
  [[`Fixed the \`<!--\` handling.\n\n## Evidence\n- Change types: non-ui\n${tests}\n${proof}\n${logs}\n\n${footer}`, [guide]], null],
  [[`Fixed the \`<!--\nhandling.\` done.\n\n## Evidence\n- Change types: non-ui\n${tests}\n${proof}\n${logs}\n\n${footer}`, [guide]], null],
  [[`Fixed \`foo\n## Evidence\n- Change types: non-ui\n- Test results: \`pnpm test\` passed all forty cases\n${proof}\n${logs}\n\n${footer}`, [guide]], null],
  [[signed("- Change types: docs", tests, proof), [guide]], null],
  [[signed("- Change types: ui.", tests, proof, video), [screenshotGuide]], missing(".github/CONTRIBUTING.md", "UI screenshots")],
  [[signed("- Change types: ui.", tests, proof, video), [guide]], null],
  [[signed("- Change types: docs, ui", tests, proof), [guide]], missing("CONTRIBUTING.md", "Change types", "UI video")],
  [[signed("- Change types: frontend", tests, proof), [guide]], missing("CONTRIBUTING.md", "Change types")],
  [[signed(tests, proof), [guide]], missing("CONTRIBUTING.md", "Change types")],
  [[signed("- Change types: hardware, performance", tests, "- Proof of change: N/A", "- Benchmarks: TBD"), [guide]], missing("CONTRIBUTING.md", "Proof of change", "On-device testing", "Benchmarks")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://example.com/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://172.16.0.1/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://169.254.10.20/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://example.com./clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://172.32.0.1/clip"), [guide]], null],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://100.64.0.1/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://192.0.2.1/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://198.51.100.1/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://203.0.113.1/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://198.18.0.1/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://0.1.2.3/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://224.0.0.1/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://videos.local/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://videos.internal/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://videos.home.arpa/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://100.128.0.1/clip"), [guide]], null],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://198.20.0.1/clip"), [guide]], null],
  [[signed("- Change types: ui", tests, proof, "- UI video: https://user:secret@videos.slop.test/clip"), [guide]], missing("CONTRIBUTING.md", "UI video")],
  [[signed("- Change types: non-ui", tests, tests, proof, logs), [guide]], missing("CONTRIBUTING.md", "Test results")],
  [[signed("- Change types: non-ui", "- Test results: passed", proof, logs), [guide]], missing("CONTRIBUTING.md", "Test results")],
  [[`Work\n\n## Evidence\n- Change types: non-ui\n${tests}`, [guide]], null],
  [[signed("- Change types: non-ui", tests, logs), [{ ...guide, truncated: true }]], null],
  [[signed("- Change types: non-ui", tests, logs), [{ ...guide, path: "README.md" }]], null],
  [[signed("- Change types: non-ui", tests, logs), [{ ...guide, text: guideText.replace("- Benchmarks:\n", "") }]], null],
  [[["Work", "## Evidence", "- Change types: non-ui", tests, logs, "## Notes", proof, "", footer].join("\n"), [guide]], missing("CONTRIBUTING.md", "Proof of change")],
], ([body, policy]) => missingSubmissionEvidence(body, policy));
