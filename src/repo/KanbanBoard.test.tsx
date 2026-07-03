import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { KanbanBoard } from "./KanbanBoard.tsx";
import { defaultTriageMapping } from "../triage/mapping.ts";
import type { Issue } from "../github/issues.ts";

const addLabels = vi.fn();
const removeLabel = vi.fn();

vi.mock("octokit", () => ({
  Octokit: vi.fn().mockImplementation(() => ({
    rest: { issues: { addLabels, removeLabel, createComment: vi.fn() } },
  })),
}));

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

describe("KanbanBoard", () => {
  it("renders a heading for each canonical column", () => {
    render(<KanbanBoard issues={[]} mapping={mapping} />);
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
        issues={[issue(42, "Fix the leak", ["ready-for-agent"])]}
        mapping={mapping}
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
    render(<KanbanBoard issues={[]} mapping={mapping} />);
    expect(screen.getAllByText("none").length).toBeGreaterThan(0);
  });

  it("groups issues into the untriaged and state columns", () => {
    render(
      <KanbanBoard
        issues={[
          issue(1, "Needs a look", ["documentation"]),
          issue(2, "Ready to go", ["ready-for-agent"]),
        ]}
        mapping={mapping}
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

describe("KanbanBoard editing (#110)", () => {
  afterEach(() => vi.clearAllMocks());

  const REPO = { owner: "acme", repo: "widgets" };

  it("offers no editing affordance without an editing context (read-only / demo)", () => {
    render(
      <KanbanBoard
        issues={[issue(1, "Fix the leak", ["needs-triage"])]}
        mapping={mapping}
      />,
    );
    expect(screen.queryByText(/change triage role/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /set role/i }),
    ).not.toBeInTheDocument();
  });

  it("reveals an in-place role editor on a card for a write-capable Viewer", () => {
    render(
      <KanbanBoard
        issues={[issue(1, "Fix the leak", ["needs-triage"])]}
        mapping={mapping}
        editing={{ token: "tok", repo: REPO, onRoleApplied: vi.fn() }}
      />,
    );
    expect(screen.getByText(/change triage role/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /set role/i }),
    ).toBeInTheDocument();
  });

  it("reports the new label set to onRoleApplied so the board can re-bucket", async () => {
    addLabels.mockResolvedValue({});
    removeLabel.mockResolvedValue({});
    const onRoleApplied = vi.fn();

    render(
      <KanbanBoard
        issues={[issue(1, "Fix the leak", ["enhancement", "needs-triage"])]}
        mapping={mapping}
        editing={{ token: "tok", repo: REPO, onRoleApplied }}
      />,
    );

    fireEvent.change(screen.getByLabelText(/triage role/i), {
      target: { value: "ready-for-agent" },
    });
    fireEvent.click(screen.getByRole("button", { name: /set role/i }));

    await screen.findByText(/triage role set/i);
    expect(onRoleApplied).toHaveBeenCalledWith(
      1,
      expect.arrayContaining(["enhancement", "ready-for-agent"]),
    );
    expect(onRoleApplied).toHaveBeenCalledWith(
      1,
      expect.not.arrayContaining(["needs-triage"]),
    );
  });
});
