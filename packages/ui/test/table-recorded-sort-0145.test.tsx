// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Table, TableHead } from "../src/components/Table.tsx";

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

it("shows the arrow and order for a recorded sort", () => {
  const host = show(
    <Table label=" ">
      <thead>
        <tr>
          <TableHead sort={" ASCENDING " as never} scope={" ROW " as never} onSort={() => undefined}>
            Name
          </TableHead>
          <TableHead sort={"sideways" as never}>Other</TableHead>
        </tr>
      </thead>
    </Table>,
  );
  expect(host.querySelector('[role="region"]')?.getAttribute("aria-label")).toBe("Table");
  const heads = [...host.querySelectorAll("th")];
  expect(heads[0]?.getAttribute("aria-sort")).toBe("ascending");
  expect(heads[0]?.getAttribute("scope")).toBe("row");
  expect(heads[0]?.querySelector("button svg")).not.toBeNull();
  expect(heads[1]?.getAttribute("aria-sort")).toBeNull();
  expect(heads[1]?.getAttribute("scope")).toBe("col");
});
