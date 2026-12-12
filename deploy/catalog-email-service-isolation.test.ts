import { describe, expect, it } from "vitest";
import { findConfigIsolationIssue, type ReviewedConfig, type ReviewedWorkerFile } from "./catalog.ts";

function config(environment: "Production" | "Staging", name: string, file: Partial<ReviewedWorkerFile>): ReviewedConfig {
  return {
    path: `apps/x/wrangler/${name}.jsonc`,
    app: "x",
    worker: name,
    template: false,
    environment,
    file: { name, workers_dev: false, preview_urls: false, ...file },
  };
}

describe("email and service-environment isolation keys", () => {
  it("refuses staging mail to a production destination address", () => {
    const production = config("Production", "prod-worker", {
      send_email: [{ name: "ADMIN_EMAIL", destination_address: "admin@example.com" }],
    });

    expect(findConfigIsolationIssue([
      production,
      config("Staging", "staging-worker", {
        send_email: [{ name: "ADMIN_EMAIL", destination_address: " ADMIN@example.com " }],
      }),
    ])).toContain("share email:admin@example.com");

    expect(findConfigIsolationIssue([
      production,
      config("Staging", "staging-worker", {
        send_email: [{ name: "ADMIN_EMAIL", allowed_destination_addresses: ["admin@example.com"] }],
      }),
    ])).toContain("share email:admin@example.com");
  });

  it("refuses a staging service binding to the production environment", () => {
    expect(findConfigIsolationIssue([
      config("Production", "prod-worker", {}),
      config("Staging", "staging-worker", {
        services: [{ binding: "API", service: "external-api", environment: "production" }],
      }),
    ])).toContain('binds service "external-api" in the production environment');
  });

  it("still separates distinct staging email destinations and service environments", () => {
    expect(findConfigIsolationIssue([
      config("Production", "prod-worker", {
        send_email: [{ name: "ADMIN_EMAIL", destination_address: "admin@example.com" }],
      }),
      config("Staging", "staging-worker", {
        send_email: [{ name: "ADMIN_EMAIL", destination_address: "staging-admin@example.com" }],
        services: [{ binding: "API", service: "external-api", environment: "staging" }],
      }),
    ])).toBeUndefined();
  });
});
