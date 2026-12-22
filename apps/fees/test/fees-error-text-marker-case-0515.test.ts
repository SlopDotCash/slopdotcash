// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { errorText } from "../src/kernels/errorText.ts";

describe("error text marker spelling", () => {
  it("ends the error text at a marker recorded in another case", () => {
    expect(errorText("provider failed REQUEST BODY: secret payload")).toBe("provider failed");
    expect(errorText("provider failed request body: secret payload")).toBe("provider failed");
  });

  it("still ends the error text at an ordinary marker as before", () => {
    expect(errorText("provider failed Request body: secret payload")).toBe("provider failed");
    expect(errorText("provider failed")).toBe("provider failed");
    expect(errorText("")).toBe("unknown error");
  });
});
