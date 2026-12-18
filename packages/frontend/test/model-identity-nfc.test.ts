import { expect, it } from "vitest";
import { clientKey, modelIdentityKey } from "../src/projections/modelIdentity.ts";

it("a model identity spelled with decomposed accents is the same identity", () => {
  expect(modelIdentityKey("provider", "cafe\u0301-model").key).toBe(modelIdentityKey("provider", "caf\u00e9-model").key);
  expect(clientKey("cafe\u0301 client")).toBe(clientKey("caf\u00e9 client"));
});
