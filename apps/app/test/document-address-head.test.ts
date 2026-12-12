import { describe, expect, test } from "vitest";
import { addressHead } from "../src/worker/document.vibe";


describe("document head address classification", () => {
  test(`a plain extra route keeps its title and canonical (spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier")`, () => {
    const head = addressHead("/record", "");
    expect(head).toBeDefined();
    expect(JSON.stringify(head)).toContain("Public record");
  });

  test(`an encoded address the app 404s gets no extra-route head (spec/frontend/routes.md, "Each route has one title, canonical and index policy, and private routes never name a private identifier")`, () => {
    expect(addressHead("/%72ecord", "")).toBeUndefined();
    expect(addressHead("/sponsor-programmes%2Fabc123", "")).toBeUndefined();
  });
});
