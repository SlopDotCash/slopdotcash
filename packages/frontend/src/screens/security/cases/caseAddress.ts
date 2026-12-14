// spec/frontend/routes.md, "A fragment destination opens its section and stays aligned until it settles or the reader takes over"
export function caseAddress(pathname: string, search: string, hash: string, caseId: string | undefined): string {
  const params = new URLSearchParams(search);
  if (caseId === undefined) params.delete("case");
  else params.set("case", caseId);
  const query = params.toString();
  return `${pathname}${query === "" ? "" : `?${query}`}${hash}`;
}
