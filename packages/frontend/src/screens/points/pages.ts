// spec/ui/pagination.md, "The page stays within the pages that exist"
import { type PageEvent, type Pages, usePagination } from "@repo/ui";

/** @throws {never} */
export function usePages(requested: number, count: number | undefined, size: number, onPage?: (page: number) => void): readonly [Pages, (event: PageEvent) => void] {
  const start = Number.isFinite(requested) ? Math.max(1, Math.trunc(requested) || 1) : 1;
  const [pages, send] = usePagination({ page: start, pages: start });
  const wanted = count === undefined || !Number.isSafeInteger(size) || size < 1 || !Number.isFinite(count) || count < 0 ? undefined : Math.max(1, Math.ceil(count / size));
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
  return Number.isSafeInteger(size) && size >= 1 && Number.isSafeInteger(pages.page) && pages.page >= 1 ? rows.slice((pages.page - 1) * size, pages.page * size) : [];
}
