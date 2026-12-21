export function pagedByAccountId(login: string, id: number, names: ReadonlyArray<string>): typeof globalThis.fetch {
  return (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.pathname !== `/users/${login}/repos` && url.pathname !== `/user/${id}/repos`) return Promise.resolve(new Response("{}", { status: 404 }));
    const page = Number(url.searchParams.get("page") ?? "1");
    const headers = new Headers({ "content-type": "application/json" });
    if (page * 100 < names.length) headers.set("link", `<${url.origin}/user/${id}/repos?type=owner&sort=pushed&per_page=100&page=${page + 1}>; rel="next"`);
    const rows = names.slice((page - 1) * 100, page * 100).map((name) => ({ full_name: name, private: false, archived: false, description: null }));
    return Promise.resolve(new Response(JSON.stringify(rows), { status: 200, headers }));
  };
}
