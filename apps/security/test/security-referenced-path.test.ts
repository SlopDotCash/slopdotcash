// spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries"
import { expect, test } from "vitest";
import { referencedPath } from "../src/scanner/review/coverage.ts";

test('a coverage reference naming its part before its line still names its file (spec/security/admission.md, "Every reviewed batch covers the next unreviewed inventory entries")', () => {
  expect(referencedPath("src/app.ts#part-1-of-3#L42")).toBe("src/app.ts");
  expect(referencedPath("src/app.ts#L42#part-1-of-3")).toBe("src/app.ts");
  expect(referencedPath("src/app.ts#signals#L7-L9")).toBe("src/app.ts");
  expect(referencedPath("./src/app.ts:42:5")).toBe("src/app.ts");
  expect(referencedPath("src/app.ts#L42:5")).toBe("src/app.ts");
  expect(referencedPath("src/app.ts#part-1-of-3:42")).toBe("src/app.ts");
  expect(referencedPath("src/app.ts:42#part-1-of-3")).toBe("src/app.ts");
  expect(referencedPath("https://example.test/src/app.ts#L42")).toBe("https://example.test/src/app.ts#L42");
});
