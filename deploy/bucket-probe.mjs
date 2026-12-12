export default {
  async fetch(request, env) {
    const url = new globalThis.URL(request.url);
    if (request.method === "GET" && url.pathname === "/list") {
      const prefix = url.searchParams.get("prefix") ?? undefined;
      const keys = [];
      const seenCursors = new Set();
      let cursor;
      do {
        const page = await env.BUCKET.list({ ...(prefix ? { prefix } : {}), ...(cursor ? { cursor } : {}) });
        for (const item of page.objects) keys.push(item.key);
        if (!page.truncated) break;
        if (!page.cursor || seenCursors.has(page.cursor)) {
          return globalThis.Response.json({ error: "list_cursor_did_not_advance" }, { status: 502 });
        }
        seenCursors.add(page.cursor);
        cursor = page.cursor;
      } while (cursor !== undefined);
      return globalThis.Response.json({ keys });
    }
    if (request.method === "GET" && url.pathname === "/read") {
      const key = url.searchParams.get("key") ?? "";
      const found = await env.BUCKET.get(key);
      if (found === null) {
        return globalThis.Response.json({ error: "not_found", key }, { status: 404 });
      }
      return new globalThis.Response(await found.arrayBuffer(), { status: 200 });
    }
    if (request.method === "PUT" && url.pathname === "/object") {
      const key = url.searchParams.get("key") ?? "";
      await env.BUCKET.put(key, await request.arrayBuffer());
      return globalThis.Response.json({ key }, { status: 201 });
    }
    if (request.method === "POST" && url.pathname === "/sql" && env.SLOP_DB !== undefined) {
      const body = await request.json();
      const queries = Array.isArray(body?.statements) ? body.statements : [];
      if (queries.length > 0) {
        const prepared = queries.map((entry) => {
          if (typeof entry === "string") return env.SLOP_DB.prepare(entry);
          const stmt = env.SLOP_DB.prepare(entry.sql);
          return Array.isArray(entry.params) && entry.params.length > 0 ? stmt.bind(...entry.params) : stmt;
        });
        await env.SLOP_DB.batch(prepared);
      }
      return globalThis.Response.json({ executed: queries.length });
    }
    return globalThis.Response.json({ error: "not_found" }, { status: 404 });
  },
};
