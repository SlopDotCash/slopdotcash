import { describe, expect, it } from "vitest";
import { findConfigIsolationIssue, type ReviewedConfig } from "./catalog.ts";

function config(buckets: readonly { binding: string; bucket_name: string }[]): ReviewedConfig {
  return {
    path: "apps/x/wrangler/prod.jsonc",
    app: "x",
    worker: "prod",
    template: false,
    environment: "Production",
    file: { name: "prod", workers_dev: false, preview_urls: false, r2_buckets: buckets },
  };
}

describe("trace and report bucket separation", () => {
  it("sees past a repeated PRIVATE_TRACES binding to the shared bucket", () => {
    const issue = findConfigIsolationIssue([
      config([
        { binding: "PRIVATE_TRACES", bucket_name: "traces-a" },
        { binding: "PRIVATE_TRACES", bucket_name: "shared" },
        { binding: "SECURITY_REPORTS", bucket_name: "shared" },
      ]),
    ]);
    expect(issue).toContain("same bucket shared");
  });

  it("still passes separate trace and report buckets", () => {
    const issue = findConfigIsolationIssue([
      config([
        { binding: "PRIVATE_TRACES", bucket_name: "traces" },
        { binding: "SECURITY_REPORTS", bucket_name: "reports" },
      ]),
    ]);
    expect(issue).toBeUndefined();
  });
});
