// spec/points/ingestion.md, "A read classifies each response and waits only for a rate limit, a retried page or a gateway error"
import { describe, expect, it } from "vitest";
import { nextLinkTarget } from "../src/github/client.vibe";

const next = "https://api.github.com/repos/acme/widgets/issues?page=2";
const last = "https://api.github.com/repos/acme/widgets/issues?page=5";

describe("nextLinkTarget", () => {
  it("reads the next relation in its quoted, unquoted, and case-variant forms", () => {
    expect(nextLinkTarget(`<${next}>; rel="next", <${last}>; rel="last"`)).toBe(next);
    expect(nextLinkTarget(`<${next}>; rel=next`)).toBe(next);
    expect(nextLinkTarget(`<${next}>; Rel="Next"`)).toBe(next);
    expect(nextLinkTarget(`<${next}>; rel="prev next"`)).toBe(next);
    expect(nextLinkTarget(`<${next}>; title="a, b"; rel="next"`)).toBe(next);
  });

  it("keeps a header without a next relation pageless", () => {
    expect(nextLinkTarget(undefined)).toBeUndefined();
    expect(nextLinkTarget(`<${last}>; rel="last"`)).toBeUndefined();
    expect(nextLinkTarget(`<${next}>; rel="nextish"`)).toBeUndefined();
    expect(nextLinkTarget(`<${last}>; title=";rel=next;"; rel="last"`)).toBeUndefined();
    expect(nextLinkTarget(`<${last}>; title="a\\\\"; rel="last", <${next}>; rel="next"`)).toBe(next);
  });
});
