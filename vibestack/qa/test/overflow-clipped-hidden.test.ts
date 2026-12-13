import vm from "node:vm";
import { describe, expect, it } from "vitest";
import { OVERFLOW_CHECK_SCRIPT, type QaOverflowFinding } from "../evidence.ts";

interface FakeStyle {
  display: string;
  visibility: string;
  opacity: string;
  overflowX: string;
  overflowY: string;
  textOverflow: string;
  position: string;
  clipPath: string;
  clip: string;
  transform: string;
  filter: string;
  perspective: string;
  contain: string;
}

interface FakeRect {
  left: number;
  right: number;
  width: number;
  height: number;
}

interface FakeElement {
  tagName: string;
  id: string;
  className: string;
  textContent: string;
  childNodes: Array<{ nodeType: number; textContent: string }>;
  parentElement: FakeElement | null;
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
  style: FakeStyle;
  rect: FakeRect;
  getAttribute: (name: string) => string | null;
  getBoundingClientRect: () => FakeRect;
}

const baseStyle: FakeStyle = {
  display: "block",
  visibility: "visible",
  opacity: "1",
  overflowX: "visible",
  overflowY: "visible",
  textOverflow: "clip",
  position: "static",
  clipPath: "none",
  clip: "auto",
  transform: "none",
  filter: "none",
  perspective: "none",
  contain: "none",
};

function element(partial: Omit<Partial<FakeElement>, "style"> & { style?: Partial<FakeStyle> }): FakeElement {
  const rect = partial.rect ?? { left: 0, right: 100, width: 100, height: 20 };
  const text = partial.textContent ?? "";
  return {
    tagName: "DIV",
    id: "",
    className: "",
    textContent: text,
    childNodes: text ? [{ nodeType: 3, textContent: text }] : [],
    parentElement: null,
    scrollWidth: rect.width,
    clientWidth: rect.width,
    scrollHeight: rect.height,
    clientHeight: rect.height,
    ...partial,
    style: { ...baseStyle, ...partial.style },
    rect,
    getAttribute: () => null,
    getBoundingClientRect: () => rect,
  };
}

function runOverflow(elements: FakeElement[], body?: FakeElement): QaOverflowFinding[] {
  const documentElement = element({ tagName: "HTML", rect: { left: 0, right: 1000, width: 1000, height: 800 } });
  const fakeWindow = {
    innerWidth: 1000,
    getComputedStyle: (el: FakeElement) => el.style,
  };
  const fakeDocument = {
    documentElement,
    body: body ?? element({ tagName: "BODY", parentElement: documentElement }),
    querySelectorAll: () => elements,
  };
  return vm.runInNewContext(OVERFLOW_CHECK_SCRIPT, { window: fakeWindow, document: fakeDocument }) as QaOverflowFinding[];
}

describe("OVERFLOW_CHECK_SCRIPT clipped and visually hidden content", () => {
  it("does not flag a screen-reader-only element as clipped text", () => {
    const srOnly = element({
      tagName: "SPAN",
      className: "sr-only",
      textContent: "Loading settings",
      rect: { left: 0, right: 1, width: 1, height: 1 },
      scrollWidth: 120,
      clientWidth: 1,
      style: { position: "absolute", overflowX: "hidden", overflowY: "hidden", clipPath: "inset(50%)" },
    });
    const legacySrOnly = element({
      tagName: "SPAN",
      className: "sr-only",
      textContent: "Banned",
      rect: { left: 0, right: 1, width: 1, height: 1 },
      scrollWidth: 60,
      clientWidth: 1,
      style: { position: "absolute", overflowX: "hidden", overflowY: "hidden", clip: "rect(0px, 0px, 0px, 0px)" },
    });
    expect(runOverflow([srOnly, legacySrOnly])).toEqual([]);
  });

  it("does not flag a carousel slide clipped by an overflow-hidden ancestor", () => {
    const track = element({
      className: "carousel",
      rect: { left: 0, right: 1000, width: 1000, height: 200 },
      style: { overflowX: "hidden", overflowY: "hidden" },
    });
    const slide = element({
      className: "slide",
      textContent: "Next slide",
      rect: { left: 1000, right: 2000, width: 1000, height: 200 },
      parentElement: track,
    });
    expect(runOverflow([track, slide])).toEqual([]);
  });

  it("does not flag content inside a fully transparent ancestor", () => {
    const faded = element({ style: { opacity: "0" } });
    const child = element({
      className: "banner",
      textContent: "Hidden banner",
      rect: { left: 0, right: 1400, width: 1400, height: 40 },
      parentElement: faded,
    });
    expect(runOverflow([child])).toEqual([]);
  });

  it("still flags a genuinely overflowing visible element", () => {
    const banner = element({
      className: "banner",
      textContent: "Wide banner",
      rect: { left: 0, right: 1400, width: 1400, height: 40 },
    });
    const findings = runOverflow([banner]);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.kind).toBe("element-overflow");
  });

  it("still flags a fixed element that escapes an overflow-hidden ancestor", () => {
    const wrapper = element({
      rect: { left: 0, right: 1000, width: 1000, height: 200 },
      style: { overflowX: "hidden" },
    });
    const fixed = element({
      className: "toast",
      textContent: "Toast",
      rect: { left: 900, right: 1400, width: 500, height: 40 },
      parentElement: wrapper,
      style: { position: "fixed" },
    });
    const findings = runOverflow([fixed]);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.kind).toBe("element-overflow");
  });

  it("still flags an absolutely positioned element whose containing block is outside the clipping ancestor", () => {
    const wrapper = element({
      rect: { left: 0, right: 1000, width: 1000, height: 200 },
      style: { overflowX: "hidden" },
    });
    const tooltip = element({
      className: "tooltip",
      textContent: "Tooltip",
      rect: { left: 900, right: 1400, width: 500, height: 40 },
      parentElement: wrapper,
      style: { position: "absolute" },
    });
    const findings = runOverflow([tooltip]);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.kind).toBe("element-overflow");
  });

  it("does not flag an absolutely positioned slide clipped by its positioned carousel", () => {
    const carousel = element({
      rect: { left: 0, right: 1000, width: 1000, height: 200 },
      style: { position: "relative", overflowX: "hidden" },
    });
    const slide = element({
      className: "slide",
      textContent: "Next slide",
      rect: { left: 1000, right: 2000, width: 1000, height: 200 },
      parentElement: carousel,
      style: { position: "absolute" },
    });
    expect(runOverflow([slide])).toEqual([]);
  });

  it("does not flag a fixed element clipped by a transformed overflow-hidden ancestor", () => {
    const wrapper = element({
      rect: { left: 0, right: 1000, width: 1000, height: 200 },
      style: { overflowX: "hidden", transform: "translateX(0px)" },
    });
    const fixed = element({
      className: "toast",
      textContent: "Toast",
      rect: { left: 900, right: 1400, width: 500, height: 40 },
      parentElement: wrapper,
      style: { position: "fixed" },
    });
    expect(runOverflow([fixed])).toEqual([]);
  });

it("does not flag sr-only clip paths serialized with 0px offsets", () => {
    const srOnly = element({
      tagName: "SPAN",
      className: "sr-only",
      textContent: "Loading settings",
      rect: { left: 0, right: 10, width: 10, height: 10 },
      scrollWidth: 120,
      clientWidth: 10,
      style: { overflowX: "hidden", clipPath: "inset(100% 0px 0px 0px)" },
    });
    const half = element({
      tagName: "SPAN",
      className: "sr-only",
      textContent: "Loading",
      rect: { left: 0, right: 10, width: 10, height: 10 },
      scrollWidth: 120,
      clientWidth: 10,
      style: { overflowX: "hidden", clipPath: "inset(50% 0px)" },
    });
    expect(runOverflow([srOnly, half])).toEqual([]);
  });

  it("does not flag descendants of a 1x1 visually hidden container", () => {
    const wrapper = element({
      className: "sr-only",
      rect: { left: 0, right: 1, width: 1, height: 1 },
      style: { position: "absolute", overflowX: "hidden", overflowY: "hidden" },
    });
    const label = element({
      tagName: "SPAN",
      textContent: "Screen reader label",
      rect: { left: 0, right: 20, width: 20, height: 20 },
      scrollWidth: 140,
      clientWidth: 20,
      parentElement: wrapper,
      style: { overflowX: "hidden" },
    });
    expect(runOverflow([label])).toEqual([]);
  });

  it("still flags visible overflow when only body clips horizontally", () => {
    const body = element({
      tagName: "BODY",
      rect: { left: 0, right: 1000, width: 1000, height: 800 },
      style: { overflowX: "hidden" },
    });
    const button = element({
      tagName: "BUTTON",
      textContent: "Checkout",
      rect: { left: 950, right: 1180, width: 230, height: 40 },
      parentElement: body,
    });
    const findings = runOverflow([button], body);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.kind).toBe("element-overflow");
  });

  it("still flags a child past the viewport inside a wider clipping container", () => {
    const section = element({
      tagName: "SECTION",
      rect: { left: 0, right: 1400, width: 1400, height: 200 },
      style: { overflowX: "hidden" },
    });
    const button = element({
      tagName: "BUTTON",
      textContent: "Checkout",
      rect: { left: 1050, right: 1200, width: 150, height: 40 },
      parentElement: section,
    });
    const findings = runOverflow([button]);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.kind).toBe("element-overflow");
  });

  it("still flags genuinely clipped text", () => {
    const label = element({
      className: "label",
      textContent: "A very long label that does not fit",
      rect: { left: 0, right: 80, width: 80, height: 20 },
      scrollWidth: 300,
      clientWidth: 80,
      style: { overflowX: "hidden" },
    });
    const findings = runOverflow([label]);
    expect(findings).toHaveLength(1);
    expect(findings[0]?.kind).toBe("clipped-text");
  });
});
