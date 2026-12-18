// @vitest-environment happy-dom
// spec/ui/index.md, "Each control kind has one primitive, and every component has stories"
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { TokenAmount } from "../src/components/TokenAmount.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("shows the token address when the symbol is blank and omits blank gross and fee parts", () => {
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  act(() => {
    root.render(<TokenAmount value="1.5" symbol="  " token="0xabc" gross="" fee=" " />);
  });
  expect(host.textContent).toContain("0xabc");
  expect(host.textContent).not.toContain("Gross");
  expect(host.textContent).not.toContain("Fee");
  act(() => {
    root.unmount();
  });
  host.remove();
});
