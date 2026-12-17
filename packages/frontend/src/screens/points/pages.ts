// spec/ui/pagination.md, "The page stays within the pages that exist"
import { type PageEvent, type Pages, usePagination } from "@repo/ui";

/** @throws {never} */
function pageSizeOf(size: number): number {
  // A zero, negative, or non-finite size would make the page count
  // infinite or NaN and resize the machine to a page total that does
  // not exist; fall back to one row per page instead.
  return Number.isFinite(size) && size >= 1 ? Math.trunc(size) : 1;
}

/** @throws {never} */
export function pageCount(count: number | undefined, size: number): number | undefined {
  // An unknown or non-finite count has no page total yet; a finite
  // count always has at least the first page.
  return count === undefined || !Number.isFinite(count) ? undefined : Math.max(1, Math.ceil(count / pageSizeOf(size)));
}

/** @throws {never} */
export function usePages(requested: number, count: number | undefined, size: number, onPage?: (page: number) => void): readonly [Pages, (event: PageEvent) => void] {
  const start = Number.isFinite(requested) ? Math.max(1, Math.trunc(requested) || 1) : 1;
  const [pages, send] = usePagination({ page: start, pages: start });
  const wanted = pageCount(count, size);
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
  const page = Number.isFinite(pages.page) ? Math.max(1, Math.trunc(pages.page)) : 1;
  const pageSize = pageSizeOf(size);
  return rows.slice((page - 1) * pageSize, page * pageSize);
}
