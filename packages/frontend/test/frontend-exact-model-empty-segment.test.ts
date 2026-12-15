// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { exactModelKey } from "../src/projections/modelIdentity.ts";

describe("exact model key", () => {
  it("refuses an empty name segment", () => {
    expect(exactModelKey("openai//gpt")).toBeNull();
    expect(exactModelKey("openai/gpt/")).toBeNull();
    expect(exactModelKey("openai/ /gpt")).toBeNull();
  });
  it("still keys a named provider and model", () => {
    expect(exactModelKey("openai/gpt-5")).toBe("openai/gpt-5");
  });
});
