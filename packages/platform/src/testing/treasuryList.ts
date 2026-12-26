import { Response, type Request } from "miniflare";

const end = "\u001a";

/** One row of Treasury's names file. @throws {never} */
export function treasuryNameRow(entry: number, remark: string, name = `EXAMPLE, Person ${entry}`, party = "individual"): string {
  return `${entry},"${name}","${party}","SAMPLE",-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,-0- ,"${remark}"`;
}

/** A Treasury export file with its end mark. @throws {never} */
export function treasuryFile(rows: readonly string[], ended = true): string {
  return rows.map((row) => `${row}\r\n`).join("") + (ended ? `${end}\r\n` : "");
}

/** The hosts Treasury serves its list from: the export route redirects to a signed file. @throws {never} */
export function treasuryHosts(state: { readonly up: boolean; readonly files: Readonly<Record<string, string>> }): Record<string, (request: Request) => Response> {
  return {
    "sanctionslistservice.ofac.treas.gov": (request) => {
      if (!state.up || (request.headers.get("user-agent") ?? "") === "") return new Response("no", { status: 503 });
      const name = new URL(request.url).pathname.split("/").at(-1) ?? "";
      return new Response(null, { status: 302, headers: { location: `https://files.example.test/${name}?signed=1` } });
    },
    "files.example.test": (request) => new Response(state.files[new URL(request.url).pathname.slice(1)] ?? "", { headers: { "last-modified": "Fri, 18 Dec 2026 15:00:00 GMT" } }),
  };
}
