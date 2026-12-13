// @vitest-environment happy-dom
// spec/security/cases.md, "A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim"
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ClaimFormView } from "../src/screens/security/program/ClaimForm.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
environment.IS_REACT_ACT_ENVIRONMENT = true;

describe("claim form advisory ID", () => {
  let root: Root | undefined;
  let container: HTMLDivElement | undefined;

  const render = async (advisory: string) => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(() =>
      Promise.resolve().then(() =>
        root?.render(
          <ClaimFormView
            projects={[{ id: "p1", name: "Project" }]}
            projectId="p1"
            advisory={advisory}
            busy={false}
            error={null}
            onProject={() => undefined}
            onAdvisory={() => undefined}
            onSubmit={() => undefined}
          />,
        ),
      ),
    );
    return container.querySelector("input");
  };

  afterEach(async () => {
    await act(() => Promise.resolve().then(() => root?.unmount()));
    container?.remove();
    root = undefined;
    container = undefined;
  });

  it("accepts an advisory ID typed in capitals (spec/security/cases.md, \"A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim\")", async () => {
    expect((await render("GHSA-4R5H-2R3X-9P8Q"))?.checkValidity()).toBe(true);
  });

  it("still refuses letters outside the advisory alphabet (spec/security/cases.md, \"A case is received once, from a Slop receipt, a verified GitHub receipt or a confirmed legacy claim\")", async () => {
    expect((await render("GHSA-aaaa-bbbb-cccc"))?.checkValidity()).toBe(false);
  });
});
