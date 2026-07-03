import { describe, expect, it } from "vitest";
import { formatAge } from "./formatAge.ts";

describe("formatAge", () => {
  const now = new Date("2026-06-29T00:00:00Z");
  it("reports recent ages", () => {
    expect(formatAge("2026-06-29T00:00:00Z", now)).toBe("today");
    expect(formatAge("2026-06-28T00:00:00Z", now)).toBe("yesterday");
    expect(formatAge("2026-06-24T00:00:00Z", now)).toBe("5 days ago");
  });
  it("reports months and years", () => {
    expect(formatAge("2026-04-01T00:00:00Z", now)).toBe("2 months ago");
    expect(formatAge("2024-06-01T00:00:00Z", now)).toBe("2 years ago");
  });
});
