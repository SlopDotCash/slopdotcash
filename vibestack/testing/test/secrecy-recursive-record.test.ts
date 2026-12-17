import { describe, expect, it } from "vitest";
import { containsSecretType } from "../../gen/secrecy.ts";

describe("containsSecretType", () => {
  it("finds a secret through a recursive record, whichever root is checked first", () => {
    const secretType = { kind: "const", name: "SecretToken" };
    const a: Record<string, unknown> = { kind: "rec" };
    const b: Record<string, unknown> = { kind: "rec" };
    const fields = (t: unknown) => (t === a ? [{ fieldType: b }, { fieldType: secretType }] : t === b ? [{ fieldType: a }] : []);
    const check = (t: unknown) => containsSecretType(t as never, (x) => x === secretType, (x) => x, fields as never, () => undefined);
    expect(check(a)).toBe(true);
    expect(check(b)).toBe(true);
  });
  it("still clears a recursive record with no secret", () => {
    const c: Record<string, unknown> = { kind: "rec" };
    const d: Record<string, unknown> = { kind: "rec" };
    const fields = (t: unknown) => (t === c ? [{ fieldType: d }] : t === d ? [{ fieldType: c }] : []);
    expect(containsSecretType(c as never, () => false, (x) => x, fields as never, () => undefined)).toBe(false);
  });
});
