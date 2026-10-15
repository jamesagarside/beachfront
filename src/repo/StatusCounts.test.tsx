import { render, screen } from "@testing-library/react";
import { StatusCounts } from "./StatusCounts.tsx";
import { buildRepoDeck } from "../core/repoDeck.ts";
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

/** The deck counts the line renders from, for a set of open issues. */
function countsFor(
  issues: Issue[],
  repoMapping: TriageMapping | null = mapping,
) {
  const estate: RepoEstate = {
    repo: { owner: "acme", repo: "widgets" },
    issues,
    mapping: repoMapping,
    runs: [],
    harnessVersion: null,
  };
  return buildRepoDeck(estate).counts;
}

describe("StatusCounts", () => {
  it("summarises the non-zero counts on one line", () => {
    render(
      <StatusCounts
        counts={countsFor([
          issue(1, ["ready-for-agent"]),
          issue(2, ["ready-for-agent"]),
          issue(3, ["needs-triage"]),
        ])}
      />,
    );
    expect(screen.getByText(/2 ready for agent/)).toBeTruthy();
    expect(screen.getByText(/1 needs triage/)).toBeTruthy();
  });

  it("omits zero-count roles from the line", () => {
    render(<StatusCounts counts={countsFor([issue(1, ["ready-for-agent"])])} />);
    expect(screen.getByText(/1 ready for agent/)).toBeTruthy();
    expect(screen.queryByText(/needs triage/)).toBeNull();
    expect(screen.queryByText(/untriaged/)).toBeNull();
    expect(screen.queryByText(/ready for human/)).toBeNull();
  });

  it("counts unlabelled issues as untriaged", () => {
    render(<StatusCounts counts={countsFor([issue(1, [])])} />);
    expect(screen.getByText(/1 untriaged/)).toBeTruthy();
  });

  it("counts a category-only issue as untriaged, matching the board (#109)", () => {
    // A `bug`-only issue has no state role; core buckets it into untriaged, so
    // the count line no longer silently drops it — it agrees with the board.
    render(<StatusCounts counts={countsFor([issue(1, ["bug"])])} />);
    expect(screen.getByText(/1 untriaged/)).toBeTruthy();
  });

  it("counts every issue as untriaged when the repo has no Mapping", () => {
    render(
      <StatusCounts
        counts={countsFor([issue(1, ["ready-for-agent"]), issue(2, [])], null)}
      />,
    );
    expect(screen.getByText(/2 untriaged/)).toBeTruthy();
  });

  it("reads 'all calm' when no role has any issues", () => {
    render(<StatusCounts counts={countsFor([])} />);
    expect(screen.getByText("all calm")).toBeTruthy();
  });
});
