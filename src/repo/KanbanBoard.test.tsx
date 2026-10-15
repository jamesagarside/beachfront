import { render, screen } from "@testing-library/react";
import { KanbanBoard } from "./KanbanBoard.tsx";
import { buildRepoDeck } from "../core/repoDeck.ts";
import { defaultTriageMapping } from "../triage/mapping.ts";
import type { RepoEstate } from "../core/estate.ts";
import type { Issue } from "../core/issue.ts";

const mapping = defaultTriageMapping();

function issue(number: number, title: string, labels: string[]): Issue {
  return {
    number,
    title,
    url: `https://github.com/acme/widgets/issues/${number}`,
    labels: labels.map((name) => ({ name, color: "" })),
    createdAt: "2026-06-01T00:00:00Z",
    comments: 0,
  };
}

/** The core deck columns the board renders from, for a set of open issues. */
function columnsFor(issues: Issue[], repoMapping = mapping) {
  const estate: RepoEstate = {
    repo: { owner: "acme", repo: "widgets" },
    issues,
    mapping: repoMapping,
    runs: [],
    harnessVersion: null,
  };
  return buildRepoDeck(estate).columns;
}

describe("KanbanBoard", () => {
  it("renders a heading for each canonical column", () => {
    render(<KanbanBoard columns={columnsFor([])} />);
    expect(
      screen.getByRole("heading", { name: "untriaged" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "ready for agent" }),
    ).toBeInTheDocument();
  });

  it("links a card to the issue url showing number and title", () => {
    render(
      <KanbanBoard
        columns={columnsFor([issue(42, "Fix the leak", ["ready-for-agent"])])}
      />,
    );
    const link = screen.getByRole("link", { name: /#42 Fix the leak/ });
    expect(link).toHaveAttribute(
      "href",
      "https://github.com/acme/widgets/issues/42",
    );
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("shows a calm placeholder for empty columns", () => {
    render(<KanbanBoard columns={columnsFor([])} />);
    expect(screen.getAllByText("none").length).toBeGreaterThan(0);
  });

  it("groups issues into the untriaged and state columns", () => {
    render(
      <KanbanBoard
        columns={columnsFor([
          issue(1, "Needs a look", ["documentation"]),
          issue(2, "Ready to go", ["ready-for-agent"]),
        ])}
      />,
    );
    expect(
      screen.getByRole("link", { name: /#1 Needs a look/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /#2 Ready to go/ }),
    ).toBeInTheDocument();
  });
});
