import { describe, expect, it, vi } from "vitest";
const captures: Array<{ subscribe: () => () => void; get: () => unknown }> = [];
vi.mock("react", () => ({ createElement: () => null, useSyncExternalStore: (subscribe: never, get: never) => { captures.push({ subscribe, get }); return get(); } }));
import { NotFoundHead, useNotFoundMounted } from "../src/app/notFoundHead.ts";
describe("notfound double unregister", () => {
  it("unregistering a not-found view twice does not hide a mounted one", () => {
    NotFoundHead();
    const register = captures[0]!.subscribe;
    const first = register(); first(); first();
    const second = register();
    useNotFoundMounted();
    expect(captures[captures.length - 1]!.get()).toBe(true);
    second();
  });
});
