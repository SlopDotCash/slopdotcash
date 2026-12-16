import { describe, expect, it } from "vitest";
import { homeLinkOf } from "../src/components/NotFound.tsx";
describe("home link", () => {
  it("a blank or unreadable way back offers no link", () => {
    expect(homeLinkOf({ href: "", label: "See open projects" })).toBeUndefined();
    expect(homeLinkOf({ href: "  ", label: "See open projects" })).toBeUndefined();
    expect(homeLinkOf({ href: "/", label: "  " })).toBeUndefined();
    expect(homeLinkOf({ href: "javascript:alert(1)", label: "Back" })).toBeUndefined();
  });
  it("a named way back stands", () => {
    expect(homeLinkOf({ href: "/", label: "See open projects" })).toEqual({ href: "/", label: "See open projects" });
  });
});
