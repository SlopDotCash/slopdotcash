// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Table, TableCaption, TableHead, TableHeader, TableRow } from "../src/components/Table.tsx";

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

it("does not crash a header whose sort order is unknown", () => {
  const host = show(
    <Table label=" ">
      <TableCaption> </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead sort={"sideways" as never} aria-sort="descending" onSort={() => {}}>
            {" "}
          </TableHead>
          <TableHead sort="descending"> Points </TableHead>
        </TableRow>
      </TableHeader>
    </Table>,
  );
  expect(host.querySelector('[role="region"]')?.getAttribute("aria-label")).toBe("Table");
  expect(host.querySelector("caption")?.textContent).toBe("Table");
  const heads = [...host.querySelectorAll("th")];
  expect(heads[0]?.getAttribute("aria-sort")).toBe("none");
  expect(heads[0]?.getAttribute("scope")).toBe("col");
  expect(heads[0]?.querySelector("button")?.textContent).toBe("Sort");
  expect(heads[1]?.getAttribute("aria-sort")).toBe("descending");
  expect(heads[1]?.textContent).toBe("Points");
});
