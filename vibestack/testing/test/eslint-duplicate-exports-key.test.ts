import { describe, expect, it } from "vitest";
import { checkManifestExports, parseJsonDocument } from "../../eslint.ts";
const issues = (exports: string) =>
  checkManifestExports(parseJsonDocument(`{"name":"x","exports":${exports}}`).root, undefined);
describe("checkManifestExports duplicate keys", () => {
  it("judges the live last value of a duplicated subpath", () => {
    expect(issues('{".":"./index.js","./style.css":"./style.js","./style.css":"./style.css"}')).toEqual([]);
  });
  it("still flags a duplicated subpath whose live value is forbidden", () => {
    expect(issues('{".":"./index.js","./style.css":"./style.css","./style.css":"./style.js"}')).toHaveLength(1);
  });
});
