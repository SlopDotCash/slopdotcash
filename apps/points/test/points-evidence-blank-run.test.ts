// spec/points/scoringPolicy.md, "A scored source records its provenance and keeps the 10-Point minimum"
import { expect, test } from "vitest";
import { extractEvidenceRows, trustedArtifacts } from "../src/collect/evidence/policy.vibe";

const logUrl = "https://github.com/user-attachments/assets/12345678-1234-1234-1234-123456789abc";

test("extractEvidenceRows keeps a details block after blank lines and stops at a following paragraph", () => {
  const withDetails = ["<!-- evidence-row:backend-logs -->", "Backend logs:", "", "  ", "<details>", `[log](${logUrl})`, "</details>"].join("\n");
  const detailsArtifacts = trustedArtifacts(extractEvidenceRows(withDetails).get("backend-logs") ?? "", ["SlopDotCash/slopdotcash"]);
  expect(detailsArtifacts.map((artifact) => artifact.url)).toEqual([logUrl]);

  const withParagraph = ["<!-- evidence-row:backend-logs -->", "Backend logs:", "", `[log](${logUrl})`].join("\n");
  const paragraphArtifacts = trustedArtifacts(extractEvidenceRows(withParagraph).get("backend-logs") ?? "", ["SlopDotCash/slopdotcash"]);
  expect(paragraphArtifacts).toEqual([]);
});

test("extractEvidenceRows reads a long blank run before a details block in linear time", () => {
  const body = `<!-- evidence-row:backend-logs -->\nBackend logs:\n${"\n".repeat(60_000)}<details>\n[log](${logUrl})\n</details>\n`;
  const started = performance.now();
  const rowText = extractEvidenceRows(body).get("backend-logs") ?? "";
  const elapsedMs = performance.now() - started;
  expect(trustedArtifacts(rowText, ["SlopDotCash/slopdotcash"]).map((artifact) => artifact.url)).toEqual([logUrl]);
  expect(elapsedMs).toBeLessThan(2_000);
});
