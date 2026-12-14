// spec/backend/blueskyReply.md, "An account is found from its handle, and only one whose data server names a single authorization server is signed in"
import { describe, expect, it } from "vitest";
import { soleDataService } from "../src/bluesky/dataServer.ts";

const pds = (serviceEndpoint: string) => ({ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint });

describe("bluesky identity document data server selection", () => {
  it("names the one data server the identity document declares", () => {
    expect(soleDataService([pds("https://pds.example")])).toEqual(pds("https://pds.example"));
    expect(soleDataService([{ id: "#other", type: "AtprotoPersonalDataServer", serviceEndpoint: "https://pds.example" }])).toBeUndefined();
    expect(soleDataService([])).toBeUndefined();
  });

  it("names no data server when the identity document declares two", () => {
    expect(soleDataService([pds("https://one.example"), pds("https://two.example")])).toBeUndefined();
    expect(soleDataService([pds("https://pds.example"), pds("https://pds.example")])).toBeUndefined();
  });
});
