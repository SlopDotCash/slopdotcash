import { describe, expect, it } from "vitest";
import { redactStringSecrets } from "./redact.ts";

describe("redactStringSecrets bare assignments", () => {
  it("redacts a secret assignment at the start of a string or after a separator", () => {
    expect(redactStringSecrets("token=abc123xyz")).toBe("token=[REDACTED]");
    expect(redactStringSecrets("retrying; api_key=abc123xyz now")).toBe("retrying; api_key=[REDACTED] now");
  });

  it("still redacts query parameters and leaves ordinary assignments alone", () => {
    expect(redactStringSecrets("https://example.com/cb?token=abc123xyz")).toBe("https://example.com/cb?token=[REDACTED]");
    expect(redactStringSecrets("region=eu-west")).toBe("region=eu-west");
  });
});
