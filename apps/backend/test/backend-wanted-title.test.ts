// spec/backend/mergeActivity.md, "Wanted issues are read with the activity and their label is created once"
import { expect, it } from "vitest";
import { titleCutToCharacters } from "../src/projects/mergeActivity/title.ts";

it('cuts a wanted issue title to 200 characters, not UTF-16 units (spec/backend/mergeActivity.md, "Wanted issues are read with the activity and their label is created once")', () => {
  expect(titleCutToCharacters("🚀".repeat(250), 200)).toBe("🚀".repeat(200));
  expect(titleCutToCharacters(`${"a".repeat(199)}🚀${"b".repeat(50)}`, 200)).toBe(`${"a".repeat(199)}🚀`);
  expect(titleCutToCharacters("short title", 200)).toBe("short title");
});
