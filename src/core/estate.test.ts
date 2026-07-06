import { aggregateEstate } from "./estate.ts";
import {
  makeIssue,
  makeRun,
  mockDataSource,
  type RepoFixture,
} from "./testSource.ts";
import { defaultTriageMapping } from "../triage/mapping.ts";
import type { EstateDataSource } from "./dataSource.ts";

const ALPHA = { owner: "alpha", repo: "one" };
const BETA = { owner: "beta", repo: "two" };

describe("aggregateEstate", () => {
  it("resolves each repo's issues, mapping, and runs from the source", async () => {
    const mapping = defaultTriageMapping();
    const source = mockDataSource([
      {
        repo: ALPHA,
        issues: [makeIssue({ number: 1 })],
        mapping,
        runs: [makeRun({ id: 10, status: "running" })],
      },
    ]);

    const estate = await aggregateEstate(source);

    expect(estate.repos).toHaveLength(1);
    expect(estate.repos[0].repo).toEqual(ALPHA);
    expect(estate.repos[0].issues.map((i) => i.number)).toEqual([1]);
    expect(estate.repos[0].mapping).toBe(mapping);
    expect(estate.repos[0].runs.map((r) => r.id)).toEqual([10]);
    expect(estate.skipped).toEqual([]);
  });

  it("keeps the source's repo order for loaded repos", async () => {
    const estate = await aggregateEstate(
      mockDataSource([{ repo: ALPHA }, { repo: BETA }]),
    );
    expect(estate.repos.map((r) => r.repo)).toEqual([ALPHA, BETA]);
  });

  it("skips a repo whose issues can't be read, keeping the rest", async () => {
    const fixtures: RepoFixture[] = [
      { repo: ALPHA, inaccessible: true },
      { repo: BETA, issues: [makeIssue({ number: 2 })] },
    ];

    const estate = await aggregateEstate(mockDataSource(fixtures));

    expect(estate.repos.map((r) => r.repo)).toEqual([BETA]);
    expect(estate.skipped).toEqual([ALPHA]);
  });

  it("degrades a failing mapping read to null without dropping the repo", async () => {
    const source: EstateDataSource = {
      ...mockDataSource([{ repo: ALPHA, issues: [makeIssue({ number: 1 })] }]),
      fetchTriageMapping: () => Promise.reject(new Error("boom")),
    };

    const estate = await aggregateEstate(source);

    expect(estate.repos).toHaveLength(1);
    expect(estate.repos[0].mapping).toBeNull();
  });

  it("degrades a failing runs read to an empty list without dropping the repo", async () => {
    const source: EstateDataSource = {
      ...mockDataSource([{ repo: ALPHA, issues: [makeIssue({ number: 1 })] }]),
      fetchAgentRuns: () => Promise.reject(new Error("boom")),
    };

    const estate = await aggregateEstate(source);

    expect(estate.repos[0].runs).toEqual([]);
  });

  it("resolves each repo's harness stamp and the current Tool-repo version", async () => {
    const estate = await aggregateEstate(
      mockDataSource(
        [{ repo: ALPHA, harnessVersion: "abc1234" }, { repo: BETA }],
        "def5678",
      ),
    );

    expect(estate.currentHarnessVersion).toBe("def5678");
    expect(estate.repos[0].harnessVersion).toBe("abc1234");
    // A repo with no stamp resolves to null, not undefined.
    expect(estate.repos[1].harnessVersion).toBeNull();
  });

  it("degrades a failing harness-stamp read to null without dropping the repo", async () => {
    const source: EstateDataSource = {
      ...mockDataSource([{ repo: ALPHA, issues: [makeIssue({ number: 1 })] }]),
      fetchHarnessVersion: () => Promise.reject(new Error("boom")),
    };

    const estate = await aggregateEstate(source);

    expect(estate.repos[0].harnessVersion).toBeNull();
  });

  it("leaves drift unknown when a source implements no harness reads", async () => {
    // An older/minimal source without the optional methods still aggregates;
    // the harness fields simply resolve null.
    const base = mockDataSource([{ repo: ALPHA }]);
    const source: EstateDataSource = {
      listRepos: base.listRepos,
      fetchOpenIssues: base.fetchOpenIssues,
      fetchTriageMapping: base.fetchTriageMapping,
      fetchAgentRuns: base.fetchAgentRuns,
    };

    const estate = await aggregateEstate(source);

    expect(estate.currentHarnessVersion).toBeNull();
    expect(estate.repos[0].harnessVersion).toBeNull();
  });
});
