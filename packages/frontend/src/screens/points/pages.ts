// spec/ui/pagination.md, "The page stays within the pages that exist"
import { type PageEvent, type Pages, usePagination } from "@repo/ui";

/** @throws {never} */
export function movedPage(pages: Pages, event: PageEvent): number | undefined {
  if (event.type === "forward") return pages.page < pages.pages ? pages.page + 1 : undefined;
  if (event.type === "back") return pages.page > 1 ? pages.page - 1 : undefined;
  return undefined;
}

/** @throws {never} */
export function usePages(requested: number, count: number | undefined, size: number, onPage?: (page: number) => void): readonly [Pages, (event: PageEvent) => void] {
  const start = Math.max(1, Math.trunc(requested) || 1);
  const [pages, send] = usePagination({ page: start, pages: start });
  const wanted = count === undefined ? undefined : Math.max(1, Math.ceil(count / size));
  if (wanted !== undefined && pages.pages !== wanted) send({ type: "resize", count: wanted });
  const move = (event: PageEvent) => {
    const next = movedPage(pages, event);
    send(event);
    if (next !== undefined) onPage?.(next);
  };
  return [pages, move];
}

/** @throws {never} */
export function pageRows<T>(rows: ReadonlyArray<T>, pages: Pages, size: number): ReadonlyArray<T> {
  return rows.slice((pages.page - 1) * size, pages.page * size);
}
