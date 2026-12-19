// spec/app/index.md, "Every opening shows a page"
import { afterEach, expect, it, vi } from "vitest";

const features: readonly (readonly [object, string])[] = [[URL, "parse"], [URL, "canParse"], [AbortSignal, "any"]];
const originals = features.map(([owner, name]) => Object.getOwnPropertyDescriptor(owner, name));

function restore() {
  features.forEach(([owner, name], at) => Object.defineProperty(owner, name, originals[at]!));
}

afterEach(restore);

it('A browser without the newer URL and AbortSignal functions still opens a page (spec/app/index.md, "Every opening shows a page")', async () => {
  const natives = features.map(([owner, name]) => Reflect.get(owner, name) as unknown);
  vi.resetModules();
  await import("../src/compat.ts");
  expect(features.map(([owner, name]) => Reflect.get(owner, name) as unknown)).toEqual(natives);

  for (const [owner, name] of features) Reflect.deleteProperty(owner, name);
  expect("parse" in URL).toBe(false);
  vi.resetModules();
  await import("../src/compat.ts");

  expect(URL.parse("/points?of=1", "https://slop.cash")?.pathname).toBe("/points");
  expect(URL.parse("/points")).toBeNull();
  expect(URL.canParse("https://slop.cash")).toBe(true);
  expect(URL.canParse("slop")).toBe(false);
  // A value that cannot become a string throws, as the native functions do;
  // it is not an unparseable address answering null or false.
  expect(() => URL.parse(Symbol("address") as unknown as string)).toThrow(TypeError);
  expect(() => URL.canParse(Symbol("address") as unknown as string)).toThrow(TypeError);
  expect(() => URL.parse("https://slop.cash", Symbol("base") as unknown as string)).toThrow(TypeError);
  expect(() => URL.parse({ toString: () => { throw new RangeError("no address"); } } as unknown as string)).toThrow(RangeError);

  const first = new AbortController();
  const second = new AbortController();
  const joined = AbortSignal.any([first.signal, second.signal]);
  expect(joined.aborted).toBe(false);
  second.abort("left the page");
  first.abort("later");
  expect(joined.reason).toBe("left the page");
  expect(AbortSignal.any([new AbortController().signal, second.signal]).reason).toBe("left the page");
  expect(AbortSignal.any([]).aborted).toBe(false);
  // Only a real AbortSignal joins, as with the native function; a plain
  // object claiming to be aborted does not stand in for one.
  expect(() => AbortSignal.any([{ aborted: true, reason: "claimed" } as unknown as AbortSignal])).toThrow(TypeError);
  expect(() => AbortSignal.any([{ aborted: false } as unknown as AbortSignal])).toThrow(TypeError);
});
