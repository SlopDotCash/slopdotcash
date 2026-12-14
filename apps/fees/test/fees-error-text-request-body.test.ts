import { describe, expect, it } from "vitest";
import { errorText } from "../src/kernels/errorText.ts";

describe("errorText request-body cutoff", () => {
  it("cuts the request body whatever case or spacing the provider label uses", () => {
    for (const label of ["Request body:", "request body:", "REQUEST BODY:", "Request body :"]) {
      const out = errorText(`provider failed ${label} {"secret":"body"}`);
      expect(out).toBe("provider failed");
      expect(out).not.toContain("secret");
    }
    expect(errorText("provider failed")).toBe("provider failed");
    expect(errorText("")).toBe("unknown error");
  });
});
