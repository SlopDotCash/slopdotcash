// spec/backend/payoutHolds.md, "A new copy replaces the old one only when it is whole and plausible"
export type Party = "person" | "entity" | "vessel" | "aircraft";

export interface ListedName {
  readonly entry: number;
  readonly alias: 0 | 1;
  readonly party: Party;
  readonly name: string;
  readonly countries: string;
}

export interface ListedWallet {
  readonly address: string;
  readonly ticker: string;
  readonly entry: number;
}

export interface TreasuryFiles {
  readonly names: string;
  readonly aliases: string;
  readonly places: string;
  readonly remarks: string;
}

export interface ParsedList {
  readonly ended: boolean;
  readonly strays: number;
  readonly unreadWallets: number;
  readonly size: { readonly names: number; readonly aliases: number; readonly wallets: number };
  readonly names: ReadonlyArray<ListedName>;
  readonly wallets: ReadonlyArray<ListedWallet>;
}

const endMark = "\u001a";
const parties: Readonly<Record<string, Party>> = { individual: "person", "": "entity", vessel: "vessel", aircraft: "aircraft" };
const walletMention = "Digital Currency Address";
const walletPattern = /Digital Currency Address *- *(?:([A-Z0-9]{2,10}) +([A-Za-z0-9]{20,128})|([A-Z]{3,5})(\d[A-Za-z0-9]{19,127}))(?![A-Za-z0-9])/gu;

function value(field: string): string {
  const text = field.trim();
  return text === "-0-" ? "" : text;
}

/** @throws {never} */
export function csvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 0;
  while (at < text.length) {
    let field = "";
    if (text[at] === '"') {
      at += 1;
      for (;;) {
        const quote = text.indexOf('"', at);
        if (quote < 0) {
          field += text.slice(at);
          at = text.length;
          break;
        }
        field += text.slice(at, quote);
        at = quote + 1;
        if (text[at] !== '"') break;
        field += '"';
        at += 1;
      }
    }
    let stop = at;
    while (stop < text.length && text[stop] !== "," && text[stop] !== "\n") stop += 1;
    field += text.slice(at, stop).replace(/\r$/u, "");
    row.push(field);
    if (stop >= text.length || text[stop] === "\n") {
      rows.push(row);
      row = [];
    }
    at = stop + 1;
  }
  if (row.length > 0) {
    row.push("");
    rows.push(row);
  }
  return rows;
}

function entryOf(field: string | undefined): number {
  return field !== undefined && /^[1-9]\d{0,9}$/u.test(field.trim()) ? Number(field) : 0;
}

/** @throws {never} */
export function comparableWallet(address: string): string {
  return /^0x[\da-f]+$/iu.test(address) ? address.toLowerCase() : address;
}

/** @throws {never} */
export function parseTreasuryList(files: TreasuryFiles): ParsedList {
  const texts = [files.names, files.aliases, files.places, files.remarks];
  const ended = texts.every((text) => text.trimEnd().endsWith(endMark));
  const [main, others, places, spilled] = texts.map((text) => csvRows(text.slice(0, Math.max(0, text.lastIndexOf(endMark)))));
  let strays = 0;
  const parts = new Map<number, Party>();
  const remarks = new Map<number, string>();
  const primary: Array<{ readonly entry: number; readonly name: string }> = [];
  for (const row of main ?? []) {
    const entry = entryOf(row[0]);
    const party = parties[value(row[2] ?? "")];
    const name = value(row[1] ?? "");
    if (row.length !== 12 || entry === 0 || party === undefined || name === "" || parts.has(entry)) {
      strays += 1;
      continue;
    }
    parts.set(entry, party);
    remarks.set(entry, value(row[11] ?? ""));
    primary.push({ entry, name });
  }
  const countries = new Map<number, Set<string>>();
  for (const row of places ?? []) {
    const entry = entryOf(row[0]);
    if (row.length !== 6 || !parts.has(entry)) {
      strays += 1;
      continue;
    }
    const country = value(row[4] ?? "");
    if (country !== "") countries.set(entry, (countries.get(entry) ?? new Set()).add(country));
  }
  for (const row of spilled ?? []) {
    const entry = entryOf(row[0]);
    if (row.length !== 2 || !parts.has(entry)) strays += 1;
    else remarks.set(entry, `${remarks.get(entry) ?? ""}${row[1] ?? ""}`);
  }
  const listed = (entry: number, alias: 0 | 1, name: string): ListedName => ({ entry, alias, party: parts.get(entry) ?? "entity", name, countries: [...countries.get(entry) ?? []].join("; ") });
  const names = primary.map(({ entry, name }) => listed(entry, 0, name));
  let aliases = 0;
  for (const row of others ?? []) {
    const entry = entryOf(row[0]);
    const name = value(row[3] ?? "");
    if (row.length !== 5 || !parts.has(entry) || name === "") {
      strays += 1;
      continue;
    }
    names.push(listed(entry, 1, name));
    aliases += 1;
  }
  const wallets = new Map<string, ListedWallet>();
  let mentioned = 0;
  let read = 0;
  for (const [entry, text] of remarks) {
    mentioned += text.split(walletMention).length - 1;
    for (const found of text.matchAll(walletPattern)) {
      read += 1;
      const address = comparableWallet(found[2] ?? found[4] ?? "");
      if (!wallets.has(address)) wallets.set(address, { address, ticker: found[1] ?? found[3] ?? "", entry });
    }
  }
  return { ended, strays, unreadWallets: mentioned - read, size: { names: primary.length, aliases, wallets: wallets.size }, names, wallets: [...wallets.values()] };
}
