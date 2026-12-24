import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureMessage } from "../src/screens/setup/proposal/run.ts";

describe("failureMessage", () => {
  it("shows a failure raised as a plain string", () => {
    expect(failureMessage(Cause.fail("Network down") as Cause.Cause<unknown>, "Something failed")).toBe("Network down");
  });
  it("keeps Error messages and the blank fallback", () => {
    expect(failureMessage(Cause.fail(new Error("Boom")) as Cause.Cause<unknown>, "Something failed")).toBe("Boom");
    expect(failureMessage(Cause.fail("   ") as Cause.Cause<unknown>, "Something failed")).toBe("Something failed");
  });
});
