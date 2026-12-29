// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { TableHead } from "../src/components/Table.tsx";

const environment = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
let root: Root | undefined;
const show = (node: ReactNode) => {
  const host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  act(() => root?.render(node));
  return host;
};
beforeAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => { act(() => root?.unmount()); root = undefined; document.body.replaceChildren(); });
afterAll(() => { environment.IS_REACT_ACT_ENVIRONMENT = undefined; });

it("shows the sort arrow on a sorted column that does not itself sort", () => {
  const host = show(
    <table>
      <thead>
        <tr>
          <TableHead sort="descending">Merged</TableHead>
          <TableHead sort="ascending">Opened</TableHead>
          <TableHead>Repository</TableHead>
        </tr>
      </thead>
    </table>,
  );
  const headers = [...host.querySelectorAll("th")];
  expect(headers.map((header) => header.getAttribute("aria-sort"))).toEqual(["descending", "ascending", null]);
  expect(headers[0]?.querySelector("svg")?.classList.contains("lucide-arrow-down")).toBe(true);
  expect(headers[1]?.querySelector("svg")?.classList.contains("lucide-arrow-up")).toBe(true);
  expect(headers[2]?.querySelector("svg")).toBeNull();
  expect(host.querySelector("button")).toBeNull();
});
