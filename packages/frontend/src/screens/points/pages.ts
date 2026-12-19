// spec/ui/pagination.md, "The page stays within the pages that exist"
import { type PageEvent, type Pages, usePagination } from "@repo/ui";

function pageSize(size: number): number {
  return Number.isSafeInteger(size) && size > 0 ? size : 1;
}

/** @throws {never} */
export function usePages(requested: number, count: number | undefined, size: number, onPage?: (page: number) => void): readonly [Pages, (event: PageEvent) => void] {
  const start = Number.isFinite(requested) ? Math.max(1, Math.trunc(requested) || 1) : 1;
  const [pages, send] = usePagination({ page: start, pages: start });
  const wanted = count === undefined || !Number.isFinite(count) ? undefined : Math.max(1, Math.ceil(Math.max(0, count) / pageSize(size)));
  if (wanted !== undefined && pages.pages !== wanted) send({ type: "resize", count: wanted });
  const move = (event: PageEvent) => {
    send(event);
    if (event.type === "forward") onPage?.(pages.page + 1);
    if (event.type === "back") onPage?.(pages.page - 1);
  };
  return [pages, move];
}

/** @throws {never} */
export function pageRows<T>(rows: ReadonlyArray<T>, pages: Pages, size: number): ReadonlyArray<T> {
  const page = Number.isFinite(pages.page) ? Math.max(1, Math.trunc(pages.page) || 1) : 1;
  const width = pageSize(size);
  return rows.slice((page - 1) * width, page * width);
}
