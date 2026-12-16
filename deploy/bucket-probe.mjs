export default {
  async fetch(request, env) {
    const url = new globalThis.URL(request.url);
    if (request.method === "GET" && url.pathname === "/list") {
      const prefix = url.searchParams.get("prefix") ?? undefined;
      const keys = [];
      let cursor;
      do {
        const page = await env.BUCKET.list({ ...(prefix ? { prefix } : {}), ...(cursor ? { cursor } : {}) });
        for (const item of page.objects) keys.push(item.key);
        cursor = page.truncated ? page.cursor : undefined;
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
      let body;
      try {
        body = await request.json();
      } catch {
        return globalThis.Response.json({ error: "bad_request" }, { status: 400 });
      }
      const queries = body?.statements;
      const wellFormed = (entry) =>
        typeof entry === "string" ||
        (entry !== null &&
          typeof entry === "object" &&
          typeof entry.sql === "string" &&
          (entry.params === undefined || Array.isArray(entry.params)));
      if (!Array.isArray(queries) || !queries.every(wellFormed)) {
        return globalThis.Response.json({ error: "bad_request" }, { status: 400 });
      }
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
