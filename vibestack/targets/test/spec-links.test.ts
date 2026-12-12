import fs from "node:fs";
import os from "node:os";
import { afterAll, describe, expect, it } from "vitest";
import { readSpecs } from "../../parse.ts";

const root = fs.mkdtempSync(`${os.tmpdir()}/vibestack-spec-links-`);
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

const leaf = (title: string) => `# ${title}\n\n## Story\n\n### Rule\n\nText.\n`;
const neighbours = {
  "spec/payments.md": leaf("Payments"),
  "spec/currency.md": leaf("Currency"),
  "spec/shared/index.md": leaf("Shared"),
};

function linksOf(body: string): string[] {
  const index = body.startsWith("##") ? `# Index\n\n${body}\n` : `# Index\n\n${body}\n\n## Story\n\n### Rule\n\nText.\n`;
  const specs = readSpecs(root, { "spec/index.md": index, ...neighbours });
  return specs.find((spec) => spec.file === "spec/index.md")!.links;
}

describe("spec links by reference", () => {
  it("follows full, collapsed and shortcut references to their definitions", () => {
    expect(linksOf("See [Payments][pay].\n\n[pay]: ./payments.md")).toEqual(["spec/payments.md"]);
    expect(linksOf("See [Payments][].\n\n[payments]: ./payments.md")).toEqual(["spec/payments.md"]);
    expect(linksOf("See [pay].\n\n[pay]: ./payments.md")).toEqual(["spec/payments.md"]);
    expect(linksOf("See [shared].\n\n[shared]: ./shared/")).toEqual(["spec/shared/index.md"]);
  });

  it("reads a definition as Markdown does: angle destination, title, next line, label case and spacing, first wins", () => {
    expect(linksOf("See [pay].\n\n[pay]: <./payments.md> \"Payments\"")).toEqual(["spec/payments.md"]);
    expect(linksOf("See [pay].\n\n[pay]:\n  ./payments.md")).toEqual(["spec/payments.md"]);
    expect(linksOf("See [Pay  Now][PAY   now].\n\n[pay now]: ./payments.md")).toEqual(["spec/payments.md"]);
    expect(linksOf("See [pay].\n\n[pay]: ./payments.md\n[pay]: ./currency.md")).toEqual(["spec/payments.md"]);
    expect(linksOf("See [pay].\n\n> [pay]: ./payments.md")).toEqual(["spec/payments.md"]);
    expect(linksOf("See [pay].\n\n- [pay]: ./payments.md")).toEqual(["spec/payments.md"]);
  });

  it("follows a link in a story heading", () => {
    expect(linksOf("## See [pay]\n\n### Rule\n\nText.\n\n[pay]: ./payments.md")).toEqual(["spec/payments.md"]);
  });

  it("refuses a reference whose definition names no spec, as it refuses an inline link", () => {
    expect(() => linksOf("See [pay].\n\n[pay]: ./missing.md")).toThrow("spec/index.md:3: ./missing.md: no spec at this path");
    expect(() => linksOf("See [Payments](./missing.md).")).toThrow("spec/index.md:3: ./missing.md: no spec at this path");
  });

  it("leaves undefined references, images, footnotes, outside targets, code spans and fenced definitions alone", () => {
    expect(linksOf("See [Payments][pay].")).toEqual([]);
    expect(linksOf("See ![Payments][pay].\n\n[pay]: ./payments.md")).toEqual([]);
    expect(linksOf("See ![pay].\n\n[pay]: ./payments.md")).toEqual([]);
    expect(linksOf("Text.[^1]\n\n[^1]: ./payments.md")).toEqual([]);
    expect(linksOf("See [site].\n\n[site]: https://example.com/payments.md")).toEqual([]);
    expect(linksOf("See [top].\n\n[top]: #top")).toEqual([]);
    expect(linksOf("See [img].\n\n[img]: ./diagram.png")).toEqual([]);
    expect(linksOf("See `[pay]`.\n\n[pay]: ./payments.md")).toEqual([]);
    expect(linksOf("See [pay].\n\n```\n[pay]: ./payments.md\n```")).toEqual([]);
    expect(linksOf("No link here.\n\n[pay]: ./missing.md")).toEqual([]);
    expect(linksOf("An array [1] and a range [a] in prose.")).toEqual([]);
  });
});
