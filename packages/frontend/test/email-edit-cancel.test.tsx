// @vitest-environment happy-dom
// spec/backend/email.md, "A verification request records the requested consent and is idempotent per request key"
// spec/backend/email.md, "Consent changes are compare-and-set and enabling binds the exact destination version"
// spec/frontend/navigation.md, "A private read belongs to the current account and navigation lifetime"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it } from "vitest";
import type { EmailPanel } from "../src/flows/account/email.vibe";
import { EmailPreferences, type EmailPreferencesProps } from "../src/screens/account/EmailPreferences.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const verifiedValue = { enabled: true, securityEnabled: false, enrollmentAvailable: true, pending: null, availability: "verified", email: "octocat@example.com", destinationVersion: "a".repeat(64) } as const;

const panelOf = (state: EmailPanel["state"]): EmailPanel => ({ state, checking: false, busy: false, editing: false, cancelled: false, problem: undefined });

const email = {
  verified: panelOf({ status: "ready", actor: "583231", value: verifiedValue }),
  unverified: panelOf({ status: "ready", actor: "583231", value: { enabled: false, securityEnabled: false, enrollmentAvailable: true, pending: null, availability: "unverified" } }),
} as const;

function props(panel: EmailPreferencesProps["panel"], extra: Partial<EmailPreferencesProps> = {}): EmailPreferencesProps {
  return {
    panel,
    signInHref: "/login?next=%2Faccount%23notifications",
    onToggle: () => {},
    onEdit: () => {},
    onCancel: () => {},
    onRequest: () => {},
    onRetry: () => {},
    ...extra,
  };
}

async function mount(p: EmailPreferencesProps) {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => {
    root.render(<EmailPreferences {...p} />);
  });
  return {
    host,
    rerender: async (next: EmailPreferencesProps) => {
      await act(async () => {
        root.render(<EmailPreferences {...next} />);
      });
    },
    formOpen: () => host.querySelector("input[type=\"email\"]") !== null,
    cancelButton: () =>
      [...host.querySelectorAll("button")].find((b) => (b.textContent?.trim() ?? "") === "Cancel") ?? null,
    editButton: () =>
      [...host.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") ?? "") === "Change email") ?? null,
    unmount: async () => {
      await act(async () => {
        root.unmount();
      });
      host.remove();
    },
  };
}

async function click(el: HTMLElement) {
  await act(async () => {
    el.click();
  });
}

describe("email edit cancel", () => {
  it("verified panel shows switches and no form", async () => {
    const view = await mount(props(email.verified));
    expect(view.formOpen()).toBe(false);
    expect(view.host.querySelectorAll("[role=\"switch\"]").length).toBe(2);
    expect(view.editButton()).not.toBeNull();
    await view.unmount();
  });

  it("editing panel opens the form with a Cancel button", async () => {
    const view = await mount(props({ ...email.verified, editing: true }));
    expect(view.formOpen()).toBe(true);
    expect(view.cancelButton()).not.toBeNull();
    await view.unmount();
  });

  it("cancel reports to the parent and sends no verification request", async () => {
    let cancels = 0;
    let requests = 0;
    const panel = { ...email.verified, editing: true };
    const view = await mount(props(panel, { onCancel: () => { cancels += 1; }, onRequest: () => { requests += 1; } }));
    await click(view.cancelButton() as HTMLElement);
    expect(cancels).toBe(1);
    expect(requests).toBe(0);
    await view.rerender(props({ ...panel, editing: false }));
    expect(view.formOpen()).toBe(false);
    await view.unmount();
  });

  it("a cancelled edit stays closed when settings is left and reopened", async () => {
    let panel = { ...email.verified, editing: true };
    const view = await mount(
      props(panel, {
        onCancel: () => {
          panel = { ...panel, editing: false, cancelled: true };
        },
      }),
    );
    expect(view.formOpen()).toBe(true);
    await click(view.cancelButton() as HTMLElement);
    await view.rerender(props(panel));
    expect(view.formOpen()).toBe(false);
    await view.unmount();
    const reopened = await mount(props(panel));
    expect(reopened.formOpen()).toBe(false);
    await reopened.unmount();
  });

  it("unverified cancel closes the auto-opened form and drops the Cancel button", async () => {
    let panel = { ...email.unverified, editing: false };
    const handlers = {
      onEdit: () => {
        panel = { ...panel, editing: true };
      },
      onCancel: () => {
        panel = { ...panel, editing: false, cancelled: true };
      },
    };
    const view = await mount(props(panel, handlers));
    expect(view.formOpen()).toBe(true);
    const input = view.host.querySelector("input[type=\"email\"]") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")?.set;
    if (!setter) throw new Error("no input value setter");
    await act(async () => {
      setter.call(input, "octocat@example.com");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await view.rerender(props(panel, handlers));
    expect(view.cancelButton()).not.toBeNull();
    await click(view.cancelButton() as HTMLElement);
    await view.rerender(props(panel, handlers));
    expect(view.formOpen()).toBe(false);
    expect(view.cancelButton()).toBeNull();
    await view.unmount();
    const reopened = await mount(props(panel, handlers));
    expect(reopened.formOpen()).toBe(false);
    await reopened.unmount();
  });

  it("unverified panel auto-opens the form and Verify submits the draft", async () => {
    let requested: unknown = null;
    const view = await mount(props(email.unverified, { onRequest: (enrollment) => { requested = enrollment; } }));
    expect(view.formOpen()).toBe(true);
    const input = view.host.querySelector("input[type=\"email\"]") as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")?.set;
    if (!setter) throw new Error("no input value setter");
    await act(async () => {
      setter.call(input, "octocat@example.com");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const verify = [...view.host.querySelectorAll("button")].find((b) => (b.textContent?.trim() ?? "") === "Verify");
    expect(verify).not.toBeNull();
    await click(verify as HTMLElement);
    expect(requested).toEqual({ email: "octocat@example.com", enabled: false, securityEnabled: false });
    await view.unmount();
  });
});
