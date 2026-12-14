// spec/backend/blueskyReply.md, "An account is found from its handle, and only one whose data server names a single authorization server is signed in"

export interface DataServiceEntry {
  readonly id: string;
  readonly type: string;
  readonly serviceEndpoint: string;
}

export function soleDataService(services: ReadonlyArray<DataServiceEntry>): DataServiceEntry | undefined {
  const matching = services.filter((each) => each.id === "#atproto_pds" && each.type === "AtprotoPersonalDataServer");
  return matching.length === 1 ? matching[0] : undefined;
}
