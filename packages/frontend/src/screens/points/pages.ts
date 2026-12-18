// spec/ui/pagination.md, "The page stays within the pages that exist"
import { type PageEvent, type Pages, usePagination } from "@repo/ui";

/** @throws {never} */
export function usePages(requested: number, count: number | undefined, size: number, onPage?: (page: number) => void): readonly [Pages, (event: PageEvent) => void] {
  const start = Math.max(1, Math.trunc(requested) || 1);
  const [pages, send] = usePagination({ page: start, pages: start });
  const wanted = count === undefined || !Number.isFinite(count) || !Number.isSafeInteger(size) || size <= 0 ? undefined : Math.max(1, Math.ceil(Math.max(0, count) / size));
  if (wanted !== undefined && pages.pages !== wanted) send({ type: "resize", count: wanted });
  const move = (event: PageEvent) => {
    send(event);
    if (event.type === "forward" && pages.page < pages.pages) onPage?.(pages.page + 1);
    if (event.type === "back" && pages.page > 1) onPage?.(pages.page - 1);
  };
  return [pages, move];
}

/** @throws {never} */
export function pageRows<T>(rows: ReadonlyArray<T>, pages: Pages, size: number): ReadonlyArray<T> {
  if (!Number.isSafeInteger(size) || size <= 0 || !Number.isSafeInteger(pages.page) || pages.page < 1) return [];
  return rows.slice((pages.page - 1) * size, pages.page * size);
}
