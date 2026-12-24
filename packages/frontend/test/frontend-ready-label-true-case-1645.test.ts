import { describe, expect, it } from "vitest";
import { draftOf } from "../src/screens/setup/update/readyLabel.ts";

const draft = (readyLabel: string) => ({
  readyLabel,
  readyApprovals: " 2 ",
  readyMaxLines: "400",
  readyMaxFiles: "20",
  readyProtectedPaths: "src/secret.ts",
});

describe("a ready label saved in another spelling", () => {
  it("still starts on for True or a padded true", () => {
    expect(draftOf(draft("True")).enabled).toBe(true);
    expect(draftOf(draft(" true ")).enabled).toBe(true);
    expect(draftOf(draft("TRUE")).approvals).toBe(2);
    expect(draftOf(draft("true")).protectedPaths).toHaveLength(1);
  });
  it("still starts off for false or any other word", () => {
    expect(draftOf(draft("false")).enabled).toBe(false);
    expect(draftOf(draft("yes")).enabled).toBe(false);
    expect(draftOf(draft("")).enabled).toBe(false);
  });
});
