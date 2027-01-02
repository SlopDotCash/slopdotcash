// spec/points/corrections.md, "October replacement PRs credit the verified original contributors by their accepted lines"
import { describe, expect, it } from "vitest";
import { referencesOriginalContributorSource } from "../src/corrections/apply/original.vibe";

const repository = "SlopDotCash/slopdotcash";

describe("referencesOriginalContributorSource URL casing", () => {
  it("reads a pull request URL whose scheme or host is not lowercase", () => {
    expect(referencesOriginalContributorSource("see https://github.com/SlopDotCash/slopdotcash/pull/123", repository, 123)).toBe(true);
    expect(referencesOriginalContributorSource("see HTTPS://GITHUB.COM/SlopDotCash/slopdotcash/pull/123", repository, 123)).toBe(true);
    expect(referencesOriginalContributorSource("see https://GitHub.com/SlopDotCash/slopdotcash/pull/123", repository, 123)).toBe(true);
  });

  it("still refuses another repository, another number, and a look-alike host", () => {
    expect(referencesOriginalContributorSource("see HTTPS://GITHUB.COM/other/repo/pull/123", repository, 123)).toBe(false);
    expect(referencesOriginalContributorSource("see HTTPS://GITHUB.COM/SlopDotCash/slopdotcash/pull/124", repository, 123)).toBe(false);
    expect(referencesOriginalContributorSource("see http\u017f://github.com/SlopDotCash/slopdotcash/pull/123", repository, 123)).toBe(false);
    expect(referencesOriginalContributorSource("see https://github.com/SlopDotCash/slopdotcash/PULL/123", repository, 123)).toBe(false);
    expect(referencesOriginalContributorSource("see HTTPS://GITHUB.COM.evil.com/SlopDotCash/slopdotcash/pull/123", repository, 123)).toBe(false);
  });
});
