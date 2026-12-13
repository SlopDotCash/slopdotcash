// spec/frontend/notifications.md, "Story: Every other cycle action surfaces in the inbox"
import { describe, expect, it } from "vitest";
import { validInboxPage } from "../src/flows/account/inbox.vibe";

function page(actionPath: string) {
  return {
    notices: [{
      id: "notice-1",
      title: "Title",
      body: "Body",
      actionLabel: "Open",
      actionPath,
      createdAt: "2026-12-13T00:00:00.000Z",
      readAt: null,
    }],
    nextCursor: null,
  };
}

describe("inbox notice action path", () => {
  it("refuses browser spellings that leave this site", () => {
    const foreign = [
      "/\\evil.example/path",
      "/\\/evil.example/path",
      "/\tevil.example",
      "/\nevil.example",
      "/\revil.example",
      "/path\\@evil.example",
    ];
    for (const actionPath of foreign) {
      expect(validInboxPage(page(actionPath)), actionPath).toBe(false);
    }
  });

  it("accepts an ordinary same-site path", () => {
    expect(validInboxPage(page("/projects/demo?tab=prizes#top"))).toBe(true);
  });

  it("still refuses protocol-relative and absolute URLs", () => {
    expect(validInboxPage(page("//evil.example/path"))).toBe(false);
    expect(validInboxPage(page("https://evil.example/path"))).toBe(false);
  });
});
