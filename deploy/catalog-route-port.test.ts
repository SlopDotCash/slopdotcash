import { describe, expect, it } from "vitest";
import { findConfigIsolationIssue, type ReviewedConfig } from "./catalog.ts";

function config(environment: "Production" | "Staging", name: string, pattern: string): ReviewedConfig {
  return {
    path: `apps/x/wrangler/${name}.jsonc`,
    app: "x",
    worker: name,
    template: false,
    environment,
    file: { name, workers_dev: false, preview_urls: false, routes: [{ pattern }] },
  };
}

describe("route isolation keys", () => {
  it("treats a route written with its default port as the same route", () => {
    const issue = findConfigIsolationIssue([
      config("Production", "prod", "slop.cash/*"),
      config("Staging", "stag", "https://slop.cash:443/*"),
    ]);
    expect(issue).toContain("share route:slop.cash");
  });

  it("still separates routes on different hosts and paths", () => {
    const issue = findConfigIsolationIssue([
      config("Production", "prod", "slop.cash/*"),
      config("Staging", "stag", "staging.slop.cash/*"),
    ]);
    expect(issue).toBeUndefined();
  });
});
