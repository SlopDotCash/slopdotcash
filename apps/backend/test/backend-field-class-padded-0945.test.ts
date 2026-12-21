// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { classOf, presentationField } from "../src/projects/owner/classify.ts";

describe("changed field classification", () => {
  it("classifies a padded field by its field", () => {
    expect(presentationField(" headline ")).toBe(true);
    expect(classOf(" name ", false)).toBe("presentation");
    expect(classOf(" reward ", false)).toBe("financial");
    expect(classOf(" repositories ", true)).toBe("executable");
    expect(classOf(" bogus ", false)).toBe("restricted");
  });
});
