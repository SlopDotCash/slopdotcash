// spec/backend/blueskyReply.md, "An account is found from its handle, and only one whose data server names a single authorization server is signed in"
import { describe, expect, it } from "vitest";
import { singleDidFromTxt, txtRecordValue } from "../src/bluesky/txt.ts";

const did = "did:plc:ebk3b5xh4mm67i7uyrrzg27t";

describe("atproto handle DNS TXT records", () => {
  it("reads the identifier from every presentation form of the record", () => {
    expect(singleDidFromTxt([`"did=${did}"`])).toBe(did);
    expect(singleDidFromTxt([`did=${did}`])).toBe(did);
    expect(singleDidFromTxt(['"did=did:plc:ebk3b5xh4mm67i7uyrr" "zg27t"'])).toBe(did);
    expect(singleDidFromTxt(['"did\\=did:plc:ebk3b5xh4mm67i7uyrrzg27t"'])).toBe(did);
    expect(singleDidFromTxt(['"did\\061did\\058plc\\058ebk3b5xh4mm67i7uyrrzg27t"'])).toBe(did);
    expect(singleDidFromTxt([`"did=${did}"`, `"did=${did}"`, '"google-site-verification=abc"'])).toBe(did);
  });

  it("holds no single identifier when records disagree or do not parse", () => {
    expect(singleDidFromTxt([`"did=${did}"`, '"did=did:plc:aaaaaaaaaaaaaaaaaaaaaaaa"'])).toBeUndefined();
    expect(singleDidFromTxt([`"did=${did}`])).toBeUndefined();
    expect(singleDidFromTxt([`"did=${did}" trailing`])).toBeUndefined();
    expect(singleDidFromTxt(['"google-site-verification=abc"'])).toBeUndefined();
    expect(singleDidFromTxt([])).toBeUndefined();
    expect(txtRecordValue('"did=did:plc:abc\\999"')).toBeUndefined();
  });
});
