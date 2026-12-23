// spec/frontend/requests.md, "Loading, empty, stale, denied, invalid and unavailable remain distinct"
import { Cause } from "effect";
import { describe, expect, it } from "vitest";
import { failureMessage } from "../src/screens/setup/proposal/run.ts";
describe("blank failure message", () => {
  it("falls back instead of showing nothing", () => {
    expect(failureMessage(Cause.fail({ message: "   " }), "The request failed.")).toBe("The request failed.");
    expect(failureMessage(Cause.fail({ message: "\t\n" }), "The request failed.")).toBe("The request failed.");
    expect(failureMessage(Cause.fail({ message: "" }), "The request failed.")).toBe("The request failed.");
    expect(failureMessage(Cause.fail({}), "The request failed.")).toBe("The request failed.");
  });
  it("still shows an ordinary message exactly as recorded", () => {
    expect(failureMessage(Cause.fail({ message: "Registry is unavailable" }), "The request failed.")).toBe("Registry is unavailable");
    expect(failureMessage(Cause.fail(new Error("Registry is unavailable")), "The request failed.")).toBe("Registry is unavailable");
  });
});
