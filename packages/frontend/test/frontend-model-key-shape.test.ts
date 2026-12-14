// spec/frontend/views.md, "Model outcome statistics aggregate self-reported identities against accepted outcomes and never change a score"
import { describe, expect, it } from "vitest";
import { exactModelKey } from "../src/projections/modelIdentity.ts";

describe("exact model key", () => {
  it("refuses whitespace, control characters and empty segments", () => {
    expect(exactModelKey("open ai/gpt-5")).toBeNull();
    expect(exactModelKey("openai/gpt 5")).toBeNull();
    expect(exactModelKey("openai//gpt-5")).toBeNull();
    expect(exactModelKey("openai/gpt-5/")).toBeNull();
    expect(exactModelKey("openai/gpt-5")).toBe("openai/gpt-5");
    expect(exactModelKey("openrouter/meta/llama-3")).toBe("openrouter/meta/llama-3");
  });
});
