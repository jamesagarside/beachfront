import { aggregateEstate } from "../core/estate.ts";
import { buildShoreline } from "../core/shoreline.ts";
import { makeIssue, mockDataSource } from "../core/testSource.ts";
import { defaultTriageMapping } from "../triage/mapping.ts";
import { tideLineText } from "./tideLine.ts";

const mapping = defaultTriageMapping();

async function shorelineFrom(fixtures: Parameters<typeof mockDataSource>[0]) {
  return buildShoreline(await aggregateEstate(mockDataSource(fixtures)));
}

describe("tideLineText", () => {
  it("reads plainly when no repos are linked", async () => {
    const shoreline = await shorelineFrom([]);
    expect(tideLineText(shoreline)).toBe("No repos linked yet.");
  });

  it("says all calm when nothing needs a human", async () => {
    const shoreline = await shorelineFrom([
      {
        repo: { owner: "a", repo: "b" },
        mapping,
        issues: [makeIssue({ number: 1, labels: [{ name: "ready-for-agent", color: "" }] })],
      },
    ]);
    expect(tideLineText(shoreline)).toBe("1 repo · all calm");
  });

  it("surfaces how many need you across the shore", async () => {
    const fixtures = Array.from({ length: 12 }, (_, i) => ({
      repo: { owner: "a", repo: `r${i}` },
      mapping,
      issues: [
        makeIssue({
          number: i,
          labels: [{ name: i < 3 ? "needs-triage" : "ready-for-agent", color: "" }],
        }),
      ],
    }));
    const shoreline = await shorelineFrom(fixtures);
    expect(tideLineText(shoreline)).toBe("9 of 12 repos calm · 3 need you");
  });
});
