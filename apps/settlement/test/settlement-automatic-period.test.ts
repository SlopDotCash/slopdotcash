import { describe, expect, it } from "vitest";
import { automaticCutoffAt, automaticPayDayAt, FIRST_PERIOD, type Period } from "../src/kernels/calendar.ts";

describe("automatic monthly instants", () => {
  it("names instants for a real period at or after the first automatic one", () => {
    expect(automaticCutoffAt(FIRST_PERIOD)).toBeTypeOf("number");
    expect(automaticPayDayAt(FIRST_PERIOD)).toBeTypeOf("number");
  });
  it("names no instant for a period that is not a calendar month", () => {
    expect(automaticCutoffAt(202613 as Period)).toBeUndefined();
    expect(automaticPayDayAt(202613 as Period)).toBeUndefined();
    expect(automaticCutoffAt(202600 as Period)).toBeUndefined();
  });
});
