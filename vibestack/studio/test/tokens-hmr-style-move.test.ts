import { describe, expect, it } from "vitest";
import { tokensHmrClientSource } from "../vite.config.ts";

describe("tokensHmrClientSource", () => {
  it("only appends the style element when it is first created", () => {
    const source = tokensHmrClientSource(".a{}");
    expect(source).toContain('if (!existing) { el.setAttribute("data-vibestack-tokens", "1"); document.head.appendChild(el); }');
    expect(source).not.toContain("el.textContent = css;\n  document.head.appendChild(el);");
  });
});
