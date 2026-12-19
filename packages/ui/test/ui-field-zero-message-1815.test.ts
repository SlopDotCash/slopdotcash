// spec/ui/controls.md, "An invalid field is described by its error, then its hint"
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Field } from "../src/components/Field.tsx";
import { Input } from "../src/components/Input.tsx";

describe("field description", () => {
  it("shows an error or hint of zero instead of dropping it", () => {
    const html = renderToStaticMarkup(createElement(Field, { label: "Count", error: 0, hint: 0 }, createElement(Input)));
    expect(html).toContain('aria-invalid="true"');
    expect(html.match(/>0<\/p>/gu)).toHaveLength(2);
  });

  it("still shows nothing for an absent error and hint", () => {
    const html = renderToStaticMarkup(createElement(Field, { label: "Count" }, createElement(Input)));
    expect(html).not.toContain("aria-invalid");
    expect(html).not.toContain("aria-describedby");
  });
});
