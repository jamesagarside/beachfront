import type { RepoRef } from "../config.ts";
import type { Issue } from "../core/issue.ts";
import { bakeDemoData, type BakeDeps, type DemoRun } from "./bake.ts";

const issue = (number: number): Issue => ({
  number,
  title: `Issue ${number}`,
  url: `https://github.com/o/r/issues/${number}`,
  labels: [],
  createdAt: "2026-07-01T00:00:00Z",
  comments: 0,
});

const run: DemoRun = {
  id: 1,
  name: "CI",
  status: "completed",
  conclusion: "success",
  url: "https://github.com/o/r/actions/runs/1",
  branch: "main",
  createdAt: "2026-07-01T00:00:00Z",
};

function deps(overrides: Partial<BakeDeps> = {}): BakeDeps {
  return {
    isPublic: async () => true,
    fetchIssues: async () => [issue(1)],
    fetchRuns: async () => [run],
    fetchTriageLabels: async () => "# Triage labels",
    now: () => "2026-07-07T12:00:00Z",
    ...overrides,
  };
}

const publicRepo: RepoRef = { owner: "jamesagarside", repo: "beachfront" };
const privateRepo: RepoRef = { owner: "jamesagarside", repo: "secret" };

describe("bakeDemoData", () => {
  it("assembles the DemoData shape the loader consumes", async () => {
    const data = await bakeDemoData([publicRepo], deps());

    expect(data.bakedAt).toBe("2026-07-07T12:00:00Z");
    expect(data.repos).toHaveLength(1);
    expect(data.repos[0]).toEqual({
      owner: "jamesagarside",
      repo: "beachfront",
      issues: [issue(1)],
      runs: [run],
      triageLabels: "# Triage labels",
    });
  });

  it("never bakes a private repo — no data is even fetched for it (ADR-0001)", async () => {
    const fetchIssues = vi.fn(async () => [issue(1)]);
    const fetchRuns = vi.fn(async () => [run]);
    const data = await bakeDemoData(
      [privateRepo],
      deps({
        isPublic: async (r) => r.repo !== "secret",
        fetchIssues,
        fetchRuns,
      }),
    );

    expect(data.repos).toHaveLength(0);
    expect(fetchIssues).not.toHaveBeenCalled();
    expect(fetchRuns).not.toHaveBeenCalled();
  });

  it("keeps only the public repos, in Registry order", async () => {
    const data = await bakeDemoData(
      [publicRepo, privateRepo],
      deps({ isPublic: async (r) => r.repo !== "secret" }),
    );

    expect(data.repos.map((r) => r.repo)).toEqual(["beachfront"]);
  });

  it("carries a null triage contract through for a repo with none", async () => {
    const data = await bakeDemoData(
      [publicRepo],
      deps({ fetchTriageLabels: async () => null }),
    );

    expect(data.repos[0].triageLabels).toBeNull();
  });
});
