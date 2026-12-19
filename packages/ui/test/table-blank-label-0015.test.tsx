// @vitest-environment happy-dom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, expect, it } from "vitest";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "../src/components/Table.tsx";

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

it("names the region and the sort button when their words are blank", () => {
  const host = show(
    <Table label=" ">
      <TableCaption> </TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead onSort={() => {}}> </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow>
          <TableCell>1</TableCell>
        </TableRow>
      </TableBody>
    </Table>,
  );
  expect(host.querySelector('[role="region"]')?.getAttribute("aria-label")).toBe("Table");
  expect(host.querySelector("caption")).toBeNull();
  expect(host.querySelector("th")?.getAttribute("aria-sort")).toBe("none");
  expect(host.querySelector("th button")?.textContent).toBe("Column");
});
