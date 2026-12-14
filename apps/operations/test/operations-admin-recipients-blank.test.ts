// spec/operations/notifications.md, "Preparation rechecks authority, consent and destination before any provider call"
import { describe, expect, it } from "vitest";
import { adminRecipients } from "../src/notify/config.vibe";

describe("adminRecipients", () => {
  it("a trailing or repeated comma does not drop every admin recipient", () => {
    expect(adminRecipients("ops@slop.test, lead@slop.test,")).toEqual(["ops@slop.test", "lead@slop.test"]);
    expect(adminRecipients("ops@slop.test,,lead@slop.test")).toEqual(["ops@slop.test", "lead@slop.test"]);
    expect(adminRecipients(" ops@slop.test ")).toEqual(["ops@slop.test"]);
  });
  it("still refuses blank, duplicate and malformed lists whole", () => {
    expect(adminRecipients("")).toBeUndefined();
    expect(adminRecipients(" , ")).toBeUndefined();
    expect(adminRecipients(undefined)).toBeUndefined();
    expect(adminRecipients("ops@slop.test, OPS@slop.test")).toBeUndefined();
    expect(adminRecipients("ops@slop.test, not-an-email")).toBeUndefined();
  });
});
