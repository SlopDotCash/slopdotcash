// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { FileField } from "../src/components/FileField.tsx";

let root: Root | undefined;
function show(node: ReactNode) {
  act(() => root?.unmount());
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
}
beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  act(() => root?.unmount());
  root = undefined;
  document.body.replaceChildren();
});

it("blank file field labels still name the picker and the remove action", () => {
  const host = show(<FileField onFiles={() => {}} file="a.png" onRemove={() => {}} chooseLabel=" " removeLabel="" />);
  expect(host.querySelector("label")!.textContent).toContain("Choose file");
  expect(host.querySelector("button")!.getAttribute("aria-label")).toBe("Remove");
  const visible = show(<FileField onFiles={() => {}} file="a.png" onRemove={() => {}} removeVisible removeLabel="  " />);
  expect(visible.querySelector("button")!.textContent).toContain("Remove");
});
