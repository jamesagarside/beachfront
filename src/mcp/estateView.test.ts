import { aggregateEstate } from "../core/estate.ts";
import { buildShoreline } from "../core/shoreline.ts";
import { makeIssue, makeRun, mockDataSource } from "../core/testSource.ts";
import { defaultTriageMapping } from "../triage/mapping.ts";
import { buildEstateView, renderEstateText } from "./estateView.ts";

const REPO_A = { owner: "octo", repo: "alpha" };
const REPO_B = { owner: "octo", repo: "beta" };

async function view(
  fixtures: Parameters<typeof mockDataSource>[0],
  currentHarnessVersion: string | null = null,
) {
  return buildEstateView(
    await aggregateEstate(mockDataSource(fixtures, currentHarnessVersion)),
  );
}

describe("buildEstateView", () => {
  it("summarises each repo: open / running / attention and role counts", async () => {
    const v = await view([
      {
        repo: REPO_A,
        mapping: defaultTriageMapping(),
        issues: [
          makeIssue({ number: 1, labels: [{ name: "ready-for-agent", color: "" }] }),
          makeIssue({ number: 2, labels: [{ name: "ready-for-agent", color: "" }] }),
          makeIssue({ number: 3, labels: [{ name: "needs-triage", color: "" }] }),
        ],
        runs: [
          makeRun({ id: 10, status: "running" }),
          makeRun({ id: 11, status: "succeeded" }),
        ],
      },
    ]);

    expect(v.repos).toHaveLength(1);
    const repo = v.repos[0];
    expect(repo.owner).toBe("octo");
    expect(repo.repo).toBe("alpha");
    expect(repo.openCount).toBe(3);
    expect(repo.runningCount).toBe(1);
    expect(repo.attentionCount).toBe(1); // the lone needs-triage issue
    expect(repo.roles).toEqual([
      { role: "needs-triage", count: 1 },
      { role: "ready-for-agent", count: 2 },
    ]);
  });

  it("rolls the tide-line totals across every loaded repo", async () => {
    const v = await view([
      {
        repo: REPO_A,
        mapping: defaultTriageMapping(),
        issues: [makeIssue({ number: 1, labels: [{ name: "needs-triage", color: "" }] })],
        runs: [makeRun({ id: 10, status: "running" })],
      },
      {
        repo: REPO_B,
        mapping: defaultTriageMapping(),
        issues: [makeIssue({ number: 2, labels: [{ name: "ready-for-agent", color: "" }] })],
        runs: [],
      },
    ]);

    expect(v.tideLine).toEqual({
      repoCount: 2,
      openCount: 2,
      attentionCount: 1,
      runningCount: 1,
    });
  });

  it("flattens the cross-repo Attention queue, bucketed and oldest-first", async () => {
    const v = await view([
      {
        repo: REPO_A,
        mapping: defaultTriageMapping(),
        issues: [
          makeIssue({ number: 1, labels: [{ name: "needs-triage", color: "" }] }),
          // ready-for-agent is handled — it stays out of the Attention queue.
          makeIssue({ number: 2, labels: [{ name: "ready-for-agent", color: "" }] }),
        ],
      },
      {
        repo: REPO_B,
        mapping: defaultTriageMapping(),
        // No recognised triage label → surfaced as untriaged.
        issues: [makeIssue({ number: 3 })],
      },
    ]);

    // Bucket order leads (untriaged → needs-triage → needs-info); handled out.
    expect(v.attention).toEqual([
      expect.objectContaining({ owner: "octo", repo: "beta", number: 3, bucket: "untriaged" }),
      expect.objectContaining({ owner: "octo", repo: "alpha", number: 1, bucket: "needs-triage" }),
    ]);
  });

  it("carries through repos the source couldn't read as skipped", async () => {
    const v = await view([
      { repo: REPO_A, issues: [makeIssue({ number: 1 })] },
      { repo: REPO_B, inaccessible: true },
    ]);
    expect(v.repos.map((r) => r.repo)).toEqual(["alpha"]);
    expect(v.skipped).toEqual([{ owner: "octo", repo: "beta" }]);
  });
});

describe("renderEstateText", () => {
  it("renders a calm, plainspoken estate summary for non-UI hosts", async () => {
    const v = await view([
      {
        repo: REPO_A,
        mapping: defaultTriageMapping(),
        issues: [
          makeIssue({ number: 1, labels: [{ name: "needs-triage", color: "" }] }),
          makeIssue({ number: 2, labels: [{ name: "ready-for-agent", color: "" }] }),
        ],
        runs: [makeRun({ id: 10, status: "running" })],
      },
    ]);

    const text = renderEstateText(v);

    expect(text).toContain("1 repo");
    expect(text).toContain("octo/alpha");
    expect(text).toContain("2 open");
    expect(text).toContain("1 need you");
    expect(text).toContain("1 running");
    // Surfaces the per-role triage breakdown so the text host sees the board too.
    expect(text).toContain("ready-for-agent");
  });

  it("notes an empty estate calmly rather than rendering nothing", async () => {
    const text = renderEstateText(await view([]));
    expect(text).toContain("No repos");
  });

  it("notes skipped repos so an inaccessible repo isn't silently dropped", async () => {
    const text = renderEstateText(
      await view([{ repo: REPO_A, inaccessible: true }]),
    );
    expect(text.toLowerCase()).toContain("skipped");
    expect(text).toContain("octo/alpha");
  });

  it("carries each repo's harness drift into the serialisable view", async () => {
    const v = await view(
      [
        { repo: REPO_A, harnessVersion: "old1234" },
        { repo: REPO_B, harnessVersion: "cur5678" },
      ],
      "cur5678",
    );

    expect(v.repos[0].harness.status).toBe("behind");
    expect(v.repos[0].harness.hint).toBe(
      "scripts/beachfront-update.sh octo/alpha",
    );
    expect(v.repos[1].harness.status).toBe("current");
  });

  it("points a behind repo at the update command in the text floor", async () => {
    const text = renderEstateText(
      await view([{ repo: REPO_A, harnessVersion: "old1234" }], "cur5678"),
    );
    expect(text).toContain("harness behind (old1234 → cur5678)");
    expect(text).toContain("scripts/beachfront-update.sh octo/alpha");
  });

  it("says so plainly when a repo's harness version is unknown", async () => {
    const text = renderEstateText(
      await view([{ repo: REPO_A }], "cur5678"), // no stamp
    );
    expect(text).toContain("harness version unknown");
  });

  it("stays calm for an up-to-date repo (no harness line)", async () => {
    const text = renderEstateText(
      await view([{ repo: REPO_A, harnessVersion: "cur5678" }], "cur5678"),
    );
    expect(text).not.toContain("harness");
  });
});

/**
 * The MCP estate view and the web Shoreline both derive from the shared-core
 * {@link buildShoreline} (#108, ADR-0010) — the web SPA reaches it through
 * `useShoreline`, the plugin through `buildEstateView`. This pins the invariant
 * at the view-model level: for one estate, the two surfaces must report the same
 * tide line and the same per-repo open / attention / running counts, so they
 * can never drift.
 */
describe("estate view ↔ web Shoreline parity", () => {
  it("reports identical numbers for identical data", async () => {
    const fixtures = [
      {
        repo: REPO_A,
        mapping: defaultTriageMapping(),
        issues: [
          makeIssue({ number: 1, labels: [{ name: "needs-triage", color: "" }] }),
          makeIssue({ number: 2, labels: [{ name: "ready-for-agent", color: "" }] }),
          makeIssue({ number: 3, labels: [{ name: "needs-info", color: "" }] }),
        ],
        runs: [
          makeRun({ id: 10, status: "running" }),
          makeRun({ id: 11, status: "queued" }),
          makeRun({ id: 12, status: "succeeded" }),
        ],
      },
      {
        repo: REPO_B,
        mapping: defaultTriageMapping(),
        issues: [makeIssue({ number: 4, labels: [{ name: "ready-for-agent", color: "" }] })],
        runs: [makeRun({ id: 20, status: "running" })],
      },
    ];

    const estate = await aggregateEstate(mockDataSource(fixtures));
    const estateView = buildEstateView(estate);
    const shoreline = buildShoreline(estate);

    // The tide line — the one-glance totals — must match exactly.
    expect(estateView.tideLine).toEqual(shoreline.tideLine);

    // And every repo's open / attention / running figures.
    estateView.repos.forEach((repoView, i) => {
      const health = shoreline.repos[i];
      expect(repoView.owner).toBe(health.repo.owner);
      expect(repoView.repo).toBe(health.repo.repo);
      expect(repoView.openCount).toBe(health.openCount);
      expect(repoView.attentionCount).toBe(health.attentionCount);
      expect(repoView.runningCount).toBe(health.runningCount);
    });
  });
});
