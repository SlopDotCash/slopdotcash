// spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live"
import { expect, it } from "vitest";
import { fieldsProblem, titled } from "../src/blog/body.ts";

function fields() {
  return {
    slug: "invisible-title",
    title: "A real title",
    summary: "A real summary",
    authorName: "Real Author",
    body: [{ kind: "paragraph" as const, text: "A real paragraph." }],
    coverMediaId: null,
  };
}

it('invisible-only blog text is blank (spec/backend/blog.md, "A post is published only with a title, a summary and a body, and stays complete while it is live")', () => {
  expect(fieldsProblem(fields())).toBeUndefined();
  expect(titled(fields())).toBe(true);
  // Zero-width space, combining marks, braille blank and word joiner show nothing.
  for (const invisible of ["\u200b\u200b", "\u0301\u0302", "\u2800\u2800", "\u2060\ufeff", "\u034f\u180b"]) {
    expect(titled({ title: invisible, summary: "A real summary" })).toBe(false);
    expect(titled({ title: "A real title", summary: invisible })).toBe(false);
    expect(fieldsProblem({ ...fields(), authorName: invisible })).toMatch(/author name/);
    expect(fieldsProblem({ ...fields(), body: [{ kind: "paragraph" as const, text: invisible }] })).toMatch(/paragraph/);
  }
  // Control-only text (C0/DEL) shows nothing either.
  for (const control of ["\u0001\u0002", "\u007f", "\u0005\u001f"]) {
    expect(titled({ title: control, summary: "A real summary" })).toBe(false);
    expect(titled({ title: "A real title", summary: control })).toBe(false);
    expect(fieldsProblem({ ...fields(), authorName: control })).toMatch(/author name/);
    expect(fieldsProblem({ ...fields(), body: [{ kind: "paragraph" as const, text: control }] })).toMatch(/paragraph/);
  }
  // Real text carrying joiners or marks still counts.
  expect(titled({ title: "Cafe\u0301 \u200d notes", summary: "A real summary" })).toBe(true);
  expect(fieldsProblem({ ...fields(), authorName: "  Real Author  " })).toBeUndefined();
});
