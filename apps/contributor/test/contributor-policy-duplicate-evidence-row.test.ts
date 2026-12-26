// spec/contributor/artifactTransport.md, "Each request carries a credential only at the GitHub authority"
import { expect, test } from "vitest";
import { planArtifacts, planCounts } from "../src/artifacts/policy.ts";

const first = "https://github.com/user-attachments/assets/aaaaaaaa-1111-2222-3333-444444444444";
const second = "https://github.com/user-attachments/assets/bbbbbbbb-1111-2222-3333-444444444444";

test("planArtifacts keeps artifacts from every section of a repeated evidence row", () => {
  const selection = {
    body: [
      "<!-- evidence-row:before-screenshots -->",
      `![before](${first})`,
      "<!-- evidence-row:before-screenshots -->",
      `![before again](${second})`,
    ].join("\n"),
    rows: [{ id: "before-screenshots", label: "Before screenshots" }],
    uploadsOnly: false,
    repositories: [],
  };
  expect(planArtifacts(selection).references.map((ref) => ref.url)).toEqual([first, second]);
  expect(planCounts(selection)).toEqual({ referenceCount: 2, uniqueArtifactCount: 2 });
});

test("planArtifacts keeps a repeated row's artifacts when a later section is empty", () => {
  const selection = {
    body: `<!-- evidence-row:before-screenshots -->\n![before](${first})\n<!-- evidence-row:before-screenshots -->\n`,
    rows: [{ id: "before-screenshots", label: "Before screenshots" }],
    uploadsOnly: false,
    repositories: [],
  };
  expect(planArtifacts(selection).references.map((ref) => ref.url)).toEqual([first]);
});
