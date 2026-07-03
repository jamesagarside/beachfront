import { normalizeRunStatus } from "./run.ts";

describe("normalizeRunStatus", () => {
  it("collapses a clean completed run to succeeded", () => {
    expect(normalizeRunStatus("completed", "success")).toBe("succeeded");
  });

  it("collapses every other completed conclusion to failed", () => {
    for (const conclusion of ["failure", "cancelled", "timed_out", null]) {
      expect(normalizeRunStatus("completed", conclusion)).toBe("failed");
    }
  });

  it("reads an in-progress run as running", () => {
    expect(normalizeRunStatus("in_progress", null)).toBe("running");
  });

  it("treats anything not started as queued", () => {
    expect(normalizeRunStatus("queued", null)).toBe("queued");
    expect(normalizeRunStatus(null, null)).toBe("queued");
  });
});
