// spec/points/census.md, "A delta reads every item that search, the event log, the open list or the dirty list names as changed since the base, and every item a base record relates to one"
import { expect, test } from "vitest";
import { searchRangeMarker, searchRangeOf } from "../src/collect/delta/dirty.vibe";

test('a search range marker with a blank or non-decimal bound is not a marker (spec/points/census.md, "A delta reads every item that search, the event log, the open list or the dirty list names as changed since the base, and every item a base record relates to one")', () => {
  const range = { repositoryNodeId: "R_1", qualifier: "closed", kindQualifier: "is:pr", fromMs: 1000, toMs: 2000 } as const;
  expect(searchRangeOf(searchRangeMarker(range))).toEqual(range);
  expect(searchRangeOf("search-range|R_1|closed|is:pr||2000")).toBeUndefined();
  expect(searchRangeOf("search-range|R_1|closed|is:pr|0x10|2000")).toBeUndefined();
  expect(searchRangeOf("search-range|R_1|closed|is:pr|1e3|2000")).toBeUndefined();
  expect(searchRangeOf("search-range|R_1|closed|is:pr| 1000|2000")).toBeUndefined();
});
