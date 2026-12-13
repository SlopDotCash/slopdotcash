// spec/points/publication.md, "An admissible candidate preserves every public record in exact order"
import { describe, expect, test } from "vitest";
import { peoplePageValid } from "../src/reads/points.vibe";

const citation = 'spec/points/publication.md, "An admissible candidate preserves every public record in exact order"';

function person(id: string) {
  return {
    actor: { id, login: `user-${id}` },
    welcome: 0,
    socialPoints: 0,
    joinedAt: "2026-12-01T00:00:00.000Z",
    x: null,
  };
}

function page(ids: string[], next: string | null) {
  return { people: ids.map(person), next };
}

const full = Array.from({ length: 500 }, (_, i) => String(2000 + i));

describe("people directory pages", () => {
  test(`refuses ids that do not continue past the cursor in order (${citation})`, () => {
    expect(peoplePageValid(page(["2", "3"], null) as never, "2")).toBe(false);
    expect(peoplePageValid(page(["3", "3"], null) as never, "2")).toBe(false);
    expect(peoplePageValid(page(["4", "3"], null) as never, "2")).toBe(false);
    expect(peoplePageValid(page(["1", "3"], null) as never, "2")).toBe(false);
  });

  test(`refuses a next cursor that is not the last member of a full page (${citation})`, () => {
    expect(peoplePageValid(page(["3", "4"], "4") as never, "2")).toBe(false);
    expect(peoplePageValid(page(full, "9999") as never, "1999")).toBe(false);
    expect(peoplePageValid(page([], "3") as never, "2")).toBe(false);
  });

  test(`accepts honest pages (${citation})`, () => {
    expect(peoplePageValid(page([], null) as never, "2")).toBe(true);
    expect(peoplePageValid(page(["3", "4"], null) as never, "2")).toBe(true);
    expect(peoplePageValid(page(full, "2499") as never, "1999")).toBe(true);
    expect(peoplePageValid(page(full, null) as never, "1999")).toBe(true);
  });
});
