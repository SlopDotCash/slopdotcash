import { describe, expect, it } from "vitest";
import { invokedTasks, stripJsonc } from "../../tasks.ts";

describe("stripJsonc", () => {
  it("removes trailing commas without touching commas inside strings", () => {
    expect(JSON.parse(stripJsonc('{"a":"x,]","b":1,}'))).toEqual({ a: "x,]", b: 1 });
    expect(JSON.parse(stripJsonc('{"a":"x,}","b":1,} // c'))).toEqual({ a: "x,}", b: 1 });
    expect(JSON.parse(stripJsonc('{"tasks":{"build":{"env":["A,]"]}},}'))).toEqual({ tasks: { build: { env: ["A,]"] } } });
  });
});

describe("invokedTasks", () => {
  it("does not read a --global-deps glob as a task", () => {
    expect(invokedTasks(["build", "--global-deps", "check", "--global-deps=.env", "lint"])).toEqual(["build", "lint"]);
    expect(invokedTasks(["check", "--", "--global-deps"])).toEqual(["check"]);
  });
});
