// spec/security/evidence.md, "Successful admission stays permanent and ordinary evidence waits ninety days"
import { describe, expect, test } from "vitest";
import { decodedJson } from "../src/evidence/assembly.ts";

const citation = `spec/security/evidence.md, "Successful admission stays permanent and ordinary evidence waits ninety days"`;
const bytes = (text: string) => new TextEncoder().encode(text);

describe("decodedJson", () => {
  test(`refuses an assembly document naming one field twice (${citation})`, () => {
    expect(() => decodedJson(bytes('{"assessmentId":"a","assessmentId":"b"}'))).toThrow();
    expect(() => decodedJson(bytes('{"assessmentId":"a","assess\\u006dentId":"b"}'))).toThrow();
    expect(decodedJson(bytes('{"assessmentId":"a"}'))).toEqual({ assessmentId: "a" });
    expect(decodedJson(bytes('{"a":{"id":"x"},"b":{"id":"y"}}'))).toEqual({ a: { id: "x" }, b: { id: "y" } });
  });
});
