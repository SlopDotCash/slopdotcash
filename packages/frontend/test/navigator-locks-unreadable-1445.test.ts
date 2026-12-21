import { describe, expect, it } from "vitest";
import { lockManager } from "../src/platform/navigatorLocks.ts";

describe("lockManager", () => {
  it("reads an unreadable lock manager as unavailable", () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      get() {
        throw new Error("restricted");
      },
    });
    try {
      expect(lockManager()).toBeUndefined();
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "navigator", descriptor);
      else Reflect.deleteProperty(globalThis, "navigator");
    }
  });
  it("still returns a readable lock manager", () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    const locks = { request: () => Promise.resolve(undefined), query: () => Promise.resolve({ held: [], pending: [] }) };
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: { locks } });
    try {
      expect(lockManager()).toBe(locks);
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "navigator", descriptor);
      else Reflect.deleteProperty(globalThis, "navigator");
    }
  });
});
