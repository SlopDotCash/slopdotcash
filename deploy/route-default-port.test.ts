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
  it("reads a staging route spelled with the default port as the production route", () => {
    const issue = findConfigIsolationIssue([
      config("Production", "prod", "https://example.com/*"),
      config("Staging", "stage", "https://example.com:443/*"),
    ]);
    expect(issue).toContain("share route:example.com");
  });

  it("keeps the other scheme's default port as another route", () => {
    expect(
      findConfigIsolationIssue([
        config("Production", "prod", "https://example.com/*"),
        config("Staging", "stage", "https://example.com:80/*"),
      ]),
    ).toBeUndefined();
    expect(
      findConfigIsolationIssue([
        config("Production", "prod", "http://example.com/*"),
        config("Staging", "stage", "http://example.com:443/*"),
      ]),
    ).toBeUndefined();
    expect(
      findConfigIsolationIssue([
        config("Production", "prod", "example.com/*"),
        config("Staging", "stage", "example.com:80/*"),
      ]),
    ).toBeUndefined();
  });

  it("keeps a non-default port as another route", () => {
    const issue = findConfigIsolationIssue([
      config("Production", "prod", "https://example.com/*"),
      config("Staging", "stage", "https://example.com:8443/*"),
    ]);
    expect(issue).toBeUndefined();
  });
});
