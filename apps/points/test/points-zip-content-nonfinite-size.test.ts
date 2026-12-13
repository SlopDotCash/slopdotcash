// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { zipContent, zipEntries } from "../src/ingestion/archive.ts";
import { zipOf } from "./support/u3/archive.ts";

const content = new TextEncoder().encode("hello world ".repeat(100));
const bytes = zipOf([{ name: "a.txt", content, deflated: true }]);

describe("zip entry content", () => {
  it("refuses a non-finite entry size before inflating", () => {
    const [entry] = zipEntries(bytes);
    expect(entry).toBeDefined();
    expect(zipContent(bytes, entry!).length).toBe(content.length);
    expect(() => zipContent(bytes, { ...entry!, size: Number.POSITIVE_INFINITY })).toThrow("archive entry size is invalid");
    expect(() => zipContent(bytes, { ...entry!, size: Number.NaN })).toThrow("archive entry size is invalid");
  });
});
