// spec/contributor/workflow.md, "Submission requires exact attribution and a fresh pre-submission read"
import { describe, expect, it } from "vitest";
import { isDeclaredModelIdentifier, isUnavailableModelIdentifier } from "../src/client/identity/model.schema.ts";

describe("unavailable model identifier", () => {
  it("reads a padded unavailable declaration as unavailable", () => {
    expect(isUnavailableModelIdentifier("unavailable")).toBe(true);
    expect(isUnavailableModelIdentifier(" unavailable ")).toBe(true);
    expect(isUnavailableModelIdentifier("UNAVAILABLE\n")).toBe(true);
    expect(isDeclaredModelIdentifier(" unavailable ")).toBe(true);
    expect(isUnavailableModelIdentifier("unavailable-model")).toBe(false);
    expect(isUnavailableModelIdentifier(42)).toBe(false);
  });
});
