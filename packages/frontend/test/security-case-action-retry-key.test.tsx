// @vitest-environment happy-dom
// spec/frontend/drafts.md, "The first send fixes a key and retries keep that key and content"; spec/security/cases.md, "Current technical approvers and triagers request information on the current report version"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import { ActionForm, type Sent } from "../src/screens/security/cases/ActionForm.tsx";
import { maintainerCase } from "../src/screens/security/cases/fixtures.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function setValue(element: HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(element, value);
  element.dispatchEvent(new Event("input", { bubbles: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}

describe("security case action retry key", () => {
  it("keeps the first key after a lost response and changes it when the content changes", async () => {
    const keys: Array<string | null> = [];
    const onSend = (_fields: Readonly<Record<string, unknown>>, key: string | null): Promise<Sent> => {
      keys.push(key);
      return Promise.resolve({ key: null, error: "The response was lost." });
    };
    const host = document.body.appendChild(document.createElement("div"));
    const root = createRoot(host);
    try {
      await act(() => Promise.resolve(root.render(<ActionForm action="request-information" record={maintainerCase} onSend={onSend} />)));
      const field = host.querySelector<HTMLTextAreaElement>("textarea");
      const button = [...host.querySelectorAll("button")].find((entry) => entry.textContent?.includes("Ask for information"));
      expect(field).not.toBeNull();
      expect(button).not.toBeUndefined();
      await act(() => {
        if (field) setValue(field, "A transaction that shows the loss.");
        return Promise.resolve();
      });
      await act(() => { button?.click(); return Promise.resolve(); });
      await act(() => { button?.click(); return Promise.resolve(); });
      expect(keys).toHaveLength(2);
      expect(keys[0]).toBeTypeOf("string");
      expect(keys[1]).toBe(keys[0]);
      await act(() => {
        if (field) setValue(field, "A different request.");
        return Promise.resolve();
      });
      await act(() => { button?.click(); return Promise.resolve(); });
      expect(keys).toHaveLength(3);
      expect(keys[2]).toBeTypeOf("string");
      expect(keys[2]).not.toBe(keys[0]);
    } finally {
      await act(() => Promise.resolve(root.unmount()));
      host.remove();
    }
  });
});
