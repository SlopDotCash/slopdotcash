// spec/operations/notifications.md, "Preparation rechecks authority, consent and destination before any provider call"
import { expect, test } from "vitest";
import { stripHeaderControls } from "../src/notifications/contracts.schema.vibe";

test('a project name cannot hide direction controls in an admin subject (spec/operations/notifications.md, "Preparation rechecks authority, consent and destination before any provider call")', () => {
  expect(stripHeaderControls("safe\u202egnp.exe")).toBe("safegnp.exe");
  expect(stripHeaderControls("a\u2066b\u2069c\u200ed\u200fe\u061cf")).toBe("abcdef");
  expect(stripHeaderControls("zero\u200bwidth\ufeffjoin\u2060ed\u00ad")).toBe("zerowidthjoined");
  expect(stripHeaderControls("Acme\u{E0068}\u{E0069}")).toBe("Acme");
  expect(stripHeaderControls("a\u{E0001}b\u206ac\u206fd\u034fe\u180ef")).toBe("abcdef");
  expect(stripHeaderControls("Café\r\nProject")).toBe("CaféProject");
});
