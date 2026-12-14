import { describe, expect, it } from "vitest";
import { findConfigIsolationIssue, type ReviewedConfig, type SlopEnvironment } from "./catalog.ts";

function config(environment: SlopEnvironment, name: string, pattern: string): ReviewedConfig {
  return {
    path: `apps/x/wrangler/${name}.jsonc`,
    app: "x",
    worker: name,
    template: false,
    environment,
    file: { name, workers_dev: false, preview_urls: false, routes: [{ pattern }] },
  };
}

describe("findConfigIsolationIssue route sharing", () => {
  it("keeps route paths that differ only in case as different routes", () => {
    const issue = findConfigIsolationIssue([
      config("Production", "prod", "example.com/api/*"),
      config("Staging", "stage", "example.com/API/*"),
    ]);
    expect(issue).toBeUndefined();
  });

  it("still reads a host spelled in another case as the same route", () => {
    const issue = findConfigIsolationIssue([
      config("Production", "prod", "example.com/api/*"),
      config("Staging", "stage", "EXAMPLE.COM/api/*"),
    ]);
    expect(issue).toContain("share route:example.com/api");
  });
});
