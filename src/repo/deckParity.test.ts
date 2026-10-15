/**
 * Cross-surface parity for the per-repo deck (#109, ADR-0010).
 *
 * The web mission deck (KanbanBoard / StatusCounts / RunMetricsPanel) now
 * renders from the shared core's {@link buildRepoDeck}, the same view-model the
 * MCP deck's {@link buildRepoDeckView} wraps. This test pins the invariant that
 * the two surfaces place every issue in the *same* bucket — especially the ones
 * that used to disagree: an issue with no single state role (category-only,
 * conflicting, or in a repo with no Mapping) must read `untriaged` on both, not
 * a web-only `other` column or an uncounted gap.
 */
import { buildRepoDeck } from "../core/repoDeck.ts";
import { buildRepoDeckView } from "../mcp/repoDeckView.ts";
import { defaultTriageMapping } from "../triage/mapping.ts";
import type { RepoEstate } from "../core/estate.ts";
import type { Issue } from "../core/issue.ts";
import type { TriageMapping } from "../triage/mapping.ts";

const mapping = defaultTriageMapping();

function issue(number: number, labels: string[]): Issue {
  return {
    number,
    title: `Issue ${number}`,
    url: `https://example.test/${number}`,
    labels: labels.map((name) => ({ name, color: "" })),
    createdAt: "2026-01-01T00:00:00Z",
    comments: 0,
  };
}

function estate(issues: Issue[], repoMapping: TriageMapping | null): RepoEstate {
  return {
    repo: { owner: "acme", repo: "widgets" },
    issues,
    mapping: repoMapping,
    runs: [],
    harnessVersion: null,
  };
}

/** Role → sorted issue numbers, as the web deck (core) buckets them. */
function webBuckets(repo: RepoEstate): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const column of buildRepoDeck(repo).columns) {
    out[column.role] = column.issues.map((i) => i.number).sort((a, b) => a - b);
  }
  return out;
}

/** Role → sorted issue numbers, as the MCP deck view buckets them. */
function mcpBuckets(repo: RepoEstate): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const column of buildRepoDeckView(repo).columns) {
    out[column.role] = column.cards.map((c) => c.number).sort((a, b) => a - b);
  }
  return out;
}

describe("web deck and MCP deck bucket identically", () => {
  it("agree on a mix that includes no-single-state issues", () => {
    const repo = estate(
      [
        issue(1, ["ready-for-agent"]),
        issue(2, ["needs-triage"]),
        issue(3, ["documentation"]), // untriaged: no recognised role
        issue(4, ["bug"]), // category-only: no state role
        issue(5, ["ready-for-agent", "wontfix"]), // conflicting state roles
      ],
      mapping,
    );

    const web = webBuckets(repo);
    expect(web).toEqual(mcpBuckets(repo));
    // and the previously-divergent issues all land in untriaged on both
    expect(web["untriaged"]).toEqual([3, 4, 5]);
  });

  it("agree that every issue is untriaged when the repo has no Mapping", () => {
    const repo = estate([issue(1, ["ready-for-agent"]), issue(2, [])], null);

    const web = webBuckets(repo);
    expect(web).toEqual(mcpBuckets(repo));
    expect(web["untriaged"]).toEqual([1, 2]);
  });

  it("expose the same columns in the same order", () => {
    const repo = estate([issue(1, ["ready-for-agent"])], mapping);
    expect(buildRepoDeck(repo).columns.map((c) => c.role)).toEqual(
      buildRepoDeckView(repo).columns.map((c) => c.role),
    );
  });
});
