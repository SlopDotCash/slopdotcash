// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { FileField } from "../src/components/FileField.tsx";

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
});

afterEach(() => {
  document.body.replaceChildren();
});

function show(node: ReactNode) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(node);
  });
  return host;
}

it("names the picker and remove action when their words are blank", () => {
  const host = show(
    <FileField onFiles={() => {}} file=" report.pdf " chooseLabel=" " removeLabel=" " invalid aria-invalid={false} onRemove={() => {}} />,
  );
  expect(host.querySelector("label")?.textContent).toContain("Choose file");
  expect(host.querySelector('[role="status"]')?.textContent).toBe("report.pdf");
  expect(host.querySelector("button")?.getAttribute("aria-label")).toBe("Remove");
  expect(host.querySelector('input[type="file"]')?.getAttribute("aria-invalid")).toBe("true");
  const none = show(<FileField onFiles={() => {}} file=" " onRemove={() => {}} />);
  expect(none.querySelector("button")).toBeNull();
  expect(none.querySelector('[role="status"]')?.textContent).toBe("");
});
