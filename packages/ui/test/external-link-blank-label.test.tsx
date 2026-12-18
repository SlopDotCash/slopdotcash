// spec/ui/controls.md, "A link to another site opens in a new tab and sends that site no referrer"
// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { ExternalLink } from "../src/index.ts";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previous = environment.IS_REACT_ACT_ENVIRONMENT;
let root: Root | undefined;
function show(node: ReactNode) {
  act(() => { root?.unmount(); });
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => { root?.render(node); });
  return host;
}
beforeAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { act(() => { root?.unmount(); }); root = undefined; document.body.replaceChildren(); });
afterAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = previous; });

it("a blank ExternalLink label leaves the link named by its text", () => {
  const host = show(<ExternalLink href="https://example.com/guide" label="   ">Guide</ExternalLink>);
  const link = host.querySelector("a");
  expect(link?.getAttribute("aria-label")).toBeNull();
  expect(link?.textContent).toBe("Guide");
  expect(link?.getAttribute("target")).toBe("_blank");
  expect(link?.getAttribute("rel")).toBe("noreferrer");

  const named = show(<ExternalLink href="https://example.com/guide" label="Guide on example.com">Guide</ExternalLink>);
  expect(named.querySelector("a")?.getAttribute("aria-label")).toBe("Guide on example.com");
});
