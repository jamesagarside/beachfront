import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../test/render.tsx";
import { RepoDeck } from "./RepoDeck.tsx";
import { defaultTriageMapping } from "../triage/mapping.ts";

/**
 * End-to-end for #110: a write-capable Viewer changes an issue's triage role
 * from its Kanban card and the board re-buckets the card into its new column,
 * with no refetch — the role change round-trips through the shared reconcile as
 * the Viewer's own token and rewrites the cached open-issues list in place.
 */
const fetchOpenIssues = vi.fn();
vi.mock("../github/issues.ts", async () => {
  const actual =
    await vi.importActual<typeof import("../github/issues.ts")>(
      "../github/issues.ts",
    );
  return {
    ...actual,
    fetchOpenIssues: (...a: unknown[]) => fetchOpenIssues(...a),
  };
});

const fetchTriageMapping = vi.fn();
vi.mock("../github/triageMapping.ts", async () => {
  const actual = await vi.importActual<
    typeof import("../github/triageMapping.ts")
  >("../github/triageMapping.ts");
  return {
    ...actual,
    fetchTriageMapping: (...a: unknown[]) => fetchTriageMapping(...a),
  };
});

const fetchRepoCapability = vi.fn();
vi.mock("../github/editIssue.ts", async () => {
  const actual = await vi.importActual<
    typeof import("../github/editIssue.ts")
  >("../github/editIssue.ts");
  return {
    ...actual,
    fetchRepoCapability: (...a: unknown[]) => fetchRepoCapability(...a),
  };
});

vi.mock("../github/runs.ts", async () => {
  const actual =
    await vi.importActual<typeof import("../github/runs.ts")>(
      "../github/runs.ts",
    );
  return { ...actual, fetchAgentRuns: () => Promise.resolve([]) };
});

const addLabels = vi.fn();
const removeLabel = vi.fn();
vi.mock("octokit", () => ({
  Octokit: vi.fn().mockImplementation(() => ({
    rest: { issues: { addLabels, removeLabel, createComment: vi.fn() } },
  })),
}));

const REPO = { owner: "acme", repo: "widgets" };

beforeEach(() => {
  fetchOpenIssues.mockResolvedValue([
    {
      number: 42,
      title: "Fix the leak",
      url: "https://github.com/acme/widgets/issues/42",
      createdAt: "2026-06-01T00:00:00Z",
      labels: [{ name: "needs-triage", color: "" }],
      comments: 0,
    },
  ]);
  fetchTriageMapping.mockResolvedValue(defaultTriageMapping());
});

afterEach(() => vi.clearAllMocks());

/** The card lives in whichever column <section> contains its heading. */
function columnRoleOf(cardTitle: RegExp): string {
  const link = screen.getByRole("link", { name: cardTitle });
  const section = link.closest("section")!;
  return within(section).getByRole("heading").textContent!.trim();
}

describe("RepoDeck triage editing (#110)", () => {
  it("re-buckets a card into its new column after a role change, no refetch", async () => {
    fetchRepoCapability.mockResolvedValue(true);
    addLabels.mockResolvedValue({});
    removeLabel.mockResolvedValue({});

    renderWithProviders(<RepoDeck token="tok" repo={REPO} />);

    // Starts in the needs-triage column.
    await screen.findByRole("link", { name: /#42 Fix the leak/ });
    expect(columnRoleOf(/#42 Fix the leak/)).toBe("needs triage");

    fireEvent.change(screen.getByLabelText("Triage role"), {
      target: { value: "ready-for-agent" },
    });
    fireEvent.click(screen.getByRole("button", { name: /set role/i }));

    // Re-buckets into ready-for-agent without a second fetch.
    await waitFor(() =>
      expect(columnRoleOf(/#42 Fix the leak/)).toBe("ready for agent"),
    );
    expect(fetchOpenIssues).toHaveBeenCalledTimes(1);
  });

  it("shows a read-only board (no editor) when the token can't write", async () => {
    fetchRepoCapability.mockResolvedValue(false);

    renderWithProviders(<RepoDeck token="tok" repo={REPO} />);

    await screen.findByRole("link", { name: /#42 Fix the leak/ });
    await waitFor(() =>
      expect(fetchRepoCapability).toHaveBeenCalled(),
    );
    expect(screen.queryByText(/change triage role/i)).not.toBeInTheDocument();
  });
});
