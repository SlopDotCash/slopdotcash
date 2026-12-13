// @vitest-environment happy-dom
// spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { LinkReportsView } from "../src/screens/security/cases/LinkReports.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("verify form advisory ID", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
    history.pushState({}, "", "/");
  });

  it("accepts an advisory ID typed in capitals and verifies its canonical spelling (spec/security/cases.md, \"A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim\")", async () => {
    history.pushState({}, "", "#security-link");
    const verified: Array<string> = [];
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(() =>
      Promise.resolve().then(() =>
        root?.render(
          <LinkReportsView
            projects={[{ id: "p1", name: "Project" }]}
            maintained={[]}
            automatic
            fallback={false}
            claim={null}
            onVerify={(_projectId, advisory) => {
              verified.push(advisory);
              return Promise.resolve({ key: null, error: null, unavailable: false });
            }}
            onRecord={() => Promise.resolve({ key: null, error: null })}
            onImport={() => Promise.resolve({ note: null, error: null })}
          />,
        ),
      ),
    );
    const input = container.querySelector("input");
    if (input === null) throw new Error("advisory input not rendered");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, "GHSA-4R5H-2R3X-9P8Q");
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(input.checkValidity()).toBe(true);
    const form = container.querySelector("form");
    if (form === null) throw new Error("verify form not rendered");
    await act(() =>
      Promise.resolve().then(() => {
        form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      }),
    );
    expect(verified).toEqual(["ghsa-4r5h-2r3x-9p8q"]);
  });
});
