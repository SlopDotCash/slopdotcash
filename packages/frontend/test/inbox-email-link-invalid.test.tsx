// @vitest-environment happy-dom
// spec/frontend/emailAction.md, "An email verify or unsubscribe token survives sign-in and is applied once to the signed-in account"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { EmailLinkAction } from "../src/screens/inbox/EmailLinkAction.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("An email link the service cannot honour", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  const renderInvalidLink = async (link: "verify" | "unsubscribe") => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(() =>
      Promise.resolve(
        root?.render(
          <EmailLinkAction
            link={link}
            step="invalid"
            signInHref="/login"
            onConfirm={() => undefined}
            onDismiss={() => undefined}
            onRetryCheck={() => undefined}
          />,
        ),
      ),
    );
    return container;
  };

  afterEach(async () => {
    await act(() => Promise.resolve(root?.unmount()));
    container?.remove();
  });

  it("shows the specified sentence for a verify link", async () => {
    const shown = await renderInvalidLink("verify");
    expect(shown.textContent).toContain("This email link is invalid.");
    expect(shown.textContent).not.toContain("Invalid link");
  });

  it("shows the specified sentence for an unsubscribe link", async () => {
    const shown = await renderInvalidLink("unsubscribe");
    expect(shown.textContent).toContain("This email link is invalid.");
    expect(shown.textContent).not.toContain("Invalid link");
  });
});
