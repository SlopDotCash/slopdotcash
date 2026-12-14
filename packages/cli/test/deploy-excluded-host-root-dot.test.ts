import { describe, expect, it } from "vitest";
import { isExcludedDeployHost } from "../src/commands/deploy.ts";

describe("isExcludedDeployHost", () => {
  it("excludes the root-dot spelling of an excluded deploy host", () => {
    expect({
      plain: isExcludedDeployHost("cloudflare.com"),
      rootDot: isExcludedDeployHost("cloudflare.com."),
      subdomainRootDot: isExcludedDeployHost("x.cloudflare.com."),
      upperRootDot: isExcludedDeployHost("ALCHEMY.RUN."),
      doubleDot: isExcludedDeployHost("cloudflare.com.."),
      lookalike: isExcludedDeployHost("notcloudflare.com"),
      suffix: isExcludedDeployHost("cloudflare.com.evil.example"),
      deployed: isExcludedDeployHost("slop.cash"),
    }).toEqual({
      plain: true,
      rootDot: true,
      subdomainRootDot: true,
      upperRootDot: true,
      doubleDot: false,
      lookalike: false,
      suffix: false,
      deployed: false,
    });
  });
});
