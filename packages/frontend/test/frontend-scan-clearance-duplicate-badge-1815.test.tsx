// @vitest-environment happy-dom
// spec/security/enforcement.md, "Each repository clears on its own admission, exemption or retained clean scan"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { ScanClearance } from "../src/screens/setup/status/ScanClearance.tsx";

beforeAll(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { document.body.replaceChildren(); });

it("lists two badges that share a label", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  const view = {
    checks: [
      { tone: "danger", icon: "fail", label: "Secret flagged" },
      { tone: "warning", icon: "held", label: "Secret flagged" },
    ],
    coverage: [],
    review: [],
  } as const;
  act(() => { root.render(<ScanClearance view={view} />); });
  expect(host.querySelectorAll("dd")).toHaveLength(2);
  expect(host.textContent?.match(/Secret flagged/gu)).toHaveLength(2);
});
