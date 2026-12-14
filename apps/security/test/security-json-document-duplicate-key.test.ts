// spec/security/admission.md, "An assessment is bound to its queued revision, commit and template"
import { assert, describe, it } from "@effect/vitest";
import { jsonDocument } from "../src/admission/binding.ts";

describe("jsonDocument", () => {
  it('refuses a repeated key at any depth (spec/security/admission.md, "An assessment is bound to its queued revision, commit and template")', () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    assert.deepStrictEqual(
      {
        repeated: jsonDocument(bytes('{"a":1,"a":2}')),
        escaped: jsonDocument(bytes('{"a":{"b":1,"\\u0062":2}}')),
        inArray: jsonDocument(bytes('[{"a":1,"a":2}]')),
        separate: jsonDocument(bytes('{"a":{"b":1},"c":{"b":2}}')),
        inString: jsonDocument(bytes('{"a":"\\"a\\":1","b":2}')),
        plain: jsonDocument(bytes('{"a":1}')),
      },
      {
        repeated: undefined,
        escaped: undefined,
        inArray: undefined,
        separate: { a: { b: 1 }, c: { b: 2 } },
        inString: { a: '"a":1', b: 2 },
        plain: { a: 1 },
      },
    );
  });
});
