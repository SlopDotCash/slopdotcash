// spec/slopbot/valueRequests.md, "A value job's GitHub read reuses a stored answer only when GitHub confirms it unchanged"
import { HttpClientRequest } from "effect/http";
import { describe, expect, it } from "vitest";
import { replayedAnswer } from "../src/value/reads/replayed.ts";

const request = HttpClientRequest.get("https://api.github.com/repos/SlopDotCash/slopdotcash");
const bytes = new TextEncoder().encode("{}");

describe("replayed answer", () => {
  it("replays an ordinary answer with its status", () => {
    expect(replayedAnswer(request, 200, {}, bytes).status).toBe(200);
  });

  it("replays a bodiless answer without handing the Response a body", () => {
    expect(replayedAnswer(request, 204, {}, bytes).status).toBe(204);
    expect(replayedAnswer(request, 205, {}, bytes).status).toBe(205);
    expect(replayedAnswer(request, 304, {}, bytes).status).toBe(304);
  });
});
