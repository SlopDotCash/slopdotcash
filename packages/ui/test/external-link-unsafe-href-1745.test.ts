import { describe, expect, it } from "vitest";
import { ExternalLink } from "../src/components/ExternalLink.tsx";

type Element = { props: Record<string, unknown> };

describe("an external link address recorded unsafely", () => {
  it("renders no href for a script or blank address", () => {
    for (const href of ["  JaVaScRiPt:alert(1)", "\u0001javascript:alert(1)", "data:text/html,hi", "   "]) {
      const element = ExternalLink({ href, children: "Example" }) as unknown as Element;
      expect(element.props.href).toBeUndefined();
      expect(element.props.target).toBeUndefined();
    }
  });
  it("still links an ordinary padded external address in a new tab", () => {
    const element = ExternalLink({ href: "  https://example.com/x  ", label: " ", children: "Example" }) as unknown as Element;
    expect(element.props.href).toBe("https://example.com/x");
    expect(element.props.target).toBe("_blank");
    expect(element.props.rel).toContain("noopener");
    expect(element.props["aria-label"]).toBeUndefined();
    expect(element.props.children).toBe("Example");
  });
});
